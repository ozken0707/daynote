import SyncTest from './dev/SyncTest'
import TodayScreen from './today/TodayScreen'

// 今はタブの切り替えがないので、今日の画面だけ。#sync で同期を確かめる仮の画面を開く
export default function App() {
  return location.hash === '#sync' ? <SyncTest /> : <TodayScreen />
}
