// 今日画面の focus(Figma「focus の題名と中身 実装前」、決まりは仕様書「focus の題名と中身」)。
// 上から、見出し、上の行、題名の列と選んだ題名の中身。題名が無ければ上の行だけ、0件なら「focusを書く」。
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { pressable } from '../list/pressable'
import { useFold } from '../list/useFold'
import { InlineMarkdown, Markdown, type OnCheck } from '../memo/Markdown'
import { subHeading } from '../model/focus'
import type { Focus, FocusTopic } from '../model/types'
import { DAY_SWITCH_MS, FOLD_MS, MOVE_EASE, motionOK } from '../today/motion'
import { Icon } from '../ui/Icon'
import { rememberTopic, useSeenTopic } from './seenTopic'
import { useCut } from './useCut'
import { focusSummary, refOf, shownTopic, type TopicRef } from './view'
import './focus-section.css'

const CLOSED_KEY = 'daynote.focusClosed'

/** 中にリンクや四角のある押せる所。中の物の上で押したキーは、中の物だけに効かせる */
function pressArea(onPress: () => void) {
  const { onKeyDown, ...rest } = pressable(onPress)
  return { ...rest, onKeyDown: (e: KeyboardEvent) => e.target === e.currentTarget && onKeyDown?.(e) }
}

type Props = {
  focus: Focus
  /** 書く画面を開く。題名を渡したら、その中身の画面から */
  onOpen: (topic?: TopicRef) => void
  onCheck: (topic: TopicRef, line: number, task: string) => void
  /** まとめて選んでいる間は、たたむだけ */
  off: boolean
}

export function FocusSection({ focus, onOpen, onCheck, off }: Props) {
  const { closed, toggle, bodyRef } = useFold(CLOSED_KEY)
  const { top, topics } = focus
  const openList = () => onOpen()
  const empty = !top.length && !topics.length

  const onFold = () => {
    toggle()
    // 題名を替えて高さが動いている途中なら、その動きはやめる(今の高さは toggle が覚えた)
    bodyRef.current?.getAnimations().forEach((a) => a.cancel())
  }

  return (
    <section className={`section focus${closed ? ' closed' : ''}`} data-section="focus">
      <div className="heading-row">
        <h2 className="heading">
          <button className="focus-name" inert={off} onClick={openList}>
            focus
          </button>
        </h2>
        <button className="focus-fold" aria-label={closed ? 'focus を開く' : 'focus をたたむ'} aria-expanded={!closed} onClick={onFold}>
          <Icon name="chevron-down" color="faint" className="chevron" />
        </button>
      </div>
      <div className="focus-body" ref={bodyRef} inert={off}>
        {closed ? (
          <p className="focus-summary" {...pressable(openList)}>
            {empty ? 'focusを書く' : focusSummary(focus)}
          </p>
        ) : (
          <>
            {(empty || top.length > 0) && (
              <div className="focus-items" {...pressArea(openList)}>
                {empty && <p className="focus-empty">focusを書く</p>}
                {top.map((line, i) => {
                  const sub = subHeading(line)
                  return (
                    <p key={i} className={sub === null ? 'focus-item' : `focus-sub${i === 0 ? ' first' : ''}`}>
                      <InlineMarkdown text={sub ?? line} />
                    </p>
                  )
                })}
              </div>
            )}
            {topics.length > 0 && <Topics topics={topics} bodyRef={bodyRef} onOpen={onOpen} onCheck={onCheck} />}
          </>
        )}
      </div>
    </section>
  )
}

type TopicsProps = Pick<Props, 'onOpen' | 'onCheck'> & { topics: FocusTopic[]; bodyRef: React.RefObject<HTMLDivElement | null> }

/** 題名の列と、選んだ題名の中身 */
function Topics({ topics, bodyRef, onOpen, onCheck }: TopicsProps) {
  const seen = useSeenTopic()
  const at = shownTopic(topics, seen)
  const ref = refOf(topics, at)
  const key = `${ref.nth}:${ref.title}`
  const [openAll, setOpenAll] = useState(false)
  // ほかの題名に替わったら、開いた分は戻す
  const [openKey, setOpenKey] = useState(key)
  if (openKey !== key) {
    setOpenKey(key)
    setOpenAll(false)
  }
  // 今見ている題名を覚える(覚えていた題名が無くなって一番上になったときも)
  useLayoutEffect(() => rememberTopic({ title: ref.title, nth: ref.nth }), [ref.title, ref.nth])

  // 高さが変わるときは、たたむ・開くと同じ動き(useFold)。動いている途中なら、今の高さから続ける
  const from = useRef<number | null>(null)
  const hold = () => {
    from.current = bodyRef.current?.offsetHeight ?? null
  }
  useLayoutEffect(() => {
    const el = bodyRef.current
    const h = from.current
    from.current = null
    if (!el || h === null) return
    el.getAnimations().forEach((a) => a.cancel())
    const to = el.offsetHeight
    if (h === to || !motionOK() || Math.max(h, to) > innerHeight / 2) return
    el.animate([{ height: `${h}px` }, { height: `${to}px` }], { duration: FOLD_MS, easing: 'ease' })
  }, [key, openAll, bodyRef])

  const listRef = useRef<HTMLDivElement>(null)
  const pressed = useMark(listRef, at)
  const pick = (i: number) => {
    if (i === at) return
    hold()
    pressed()
    rememberTopic(refOf(topics, i))
  }

  return (
    <div className="focus-topics">
      <div className="focus-titles" ref={listRef}>
        {topics.map((t, i) => (
          <button key={i} className={`focus-title${i === at ? ' current' : ''}`} aria-pressed={i === at} onClick={() => pick(i)}>
            <span className="md-title">
              <InlineMarkdown text={t.title} plainLinks />
            </span>
          </button>
        ))}
        <span className="focus-mark" aria-hidden />
      </div>
      <TopicBody
        key={key}
        body={topics[at].body}
        openAll={openAll}
        onOpenAll={() => {
          hold()
          setOpenAll(!openAll)
        }}
        onOpen={() => onOpen(ref)}
        onCheck={(line, task) => onCheck(ref, line, task)}
      />
    </div>
  )
}

/** 選んだ題名の左の四角。押して替えたときだけ、タブの印と同じ動きですべる。返す関数は、押したときに呼ぶ */
function useMark(listRef: React.RefObject<HTMLDivElement | null>, at: number) {
  const slide = useRef(false)
  const y = useRef<number | null>(null)
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const place = () => {
      const mark = list.querySelector<HTMLElement>('.focus-mark')
      const title = list.querySelectorAll<HTMLElement>('.focus-title')[at]
      if (!mark || !title || title.offsetTop === y.current) return
      y.current = title.offsetTop
      mark.style.transition = slide.current && motionOK() ? `transform ${DAY_SWITCH_MS}ms ${MOVE_EASE}` : 'none'
      mark.style.transform = `translateY(${y.current}px)`
      slide.current = false
    }
    // 描き直しのたびに合わせる(場所が同じなら何もしないので、すべっている途中でも止まらない)
    place()
    // 題名の折り返しが変わったら、動かさずに合わせ直す
    const ro = new ResizeObserver(place)
    ro.observe(list)
    return () => ro.disconnect()
  })
  return () => {
    slide.current = true
  }
}

type BodyProps = { body: string; openAll: boolean; onOpenAll: () => void; onOpen: () => void; onCheck: OnCheck }

/** 中身。10行で切り、下に「あとN行」。チェックの四角は押せて、ほかの所を押すとその題名を書く画面が開く */
function TopicBody({ body, openAll, onOpenAll, onOpen, onCheck }: BodyProps) {
  const { cutRef, moreRef } = useCut(body, openAll)
  if (!body)
    return (
      <p className="focus-content focus-none" {...pressable(onOpen)}>
        中身を書く
      </p>
    )
  return (
    <div className="focus-right">
      <div className="focus-content" {...pressArea(onOpen)}>
        <div className="focus-cut" ref={cutRef}>
          <Markdown className="focus-md" text={body} onCheck={onCheck} />
        </div>
      </div>
      {/* 字と出し入れは useCut が決める(描く前に行を数えるため) */}
      <button className="focus-more" ref={moreRef} aria-expanded={openAll} hidden onClick={onOpenAll} />
    </div>
  )
}
