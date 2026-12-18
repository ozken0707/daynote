# アプリアイコンの原本

Figma「アプリアイコン」ページから書き出したもの(仕様書「アプリアイコン」)。

- `daynote-icon.svg`: day / note の2段(1024×1024)。512・192・180 の元
- `daynote-icon-small.svg`: 小さい印「d と点」(1024×1024)。32・16 の元

アプリが読むのは `public/icons/` の PNG(Figma から各大きさで書き出し、角は丸めない)。

| ファイル | 大きさ | 使う所 |
| --- | --- | --- |
| icon-512.png・icon-192.png | 512・192 | manifest(purpose: any と maskable の両方。パソコンの Chrome は any が無いとインストールできない) |
| apple-touch-icon.png | 180 | iPhone のホーム画面 |
| favicon-32.png・favicon-16.png | 32・16 | ブラウザのタブ |

形を変えたときは、Figma で直してから、ここと public/icons/ を書き出し直す。
