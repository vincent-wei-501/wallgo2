# 牆壁圍棋 貳（Wall Go II）

7×7 棋盤、2–4 人的圍地遊戲。單機（對戰電腦／同機輪流）與連線對戰。

- 前端：React + TypeScript + Vite，純靜態網站，可放 GitHub Pages
- 連線：Firebase Realtime Database + 匿名登入（免費 Spark 方案，不需要自己的伺服器）
- 規則引擎與 AI 在 `shared/`，單機、連線共用同一份

## 本機執行

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # 規則引擎自我對局 + 同步層檢查
npm run build    # 產生 client/dist
```

單機模式不需要任何設定。連線模式需要先完成下面的 Firebase 設定。

## Firebase 設定（連線對戰）

1. 到 Firebase 主控台建立新專案（不需要 Google Analytics）。
2. Build → Authentication → Sign-in method，啟用「匿名」。
3. Build → Realtime Database → 建立資料庫（地區選 asia-southeast1 之類離台灣近的），先選鎖定模式。
4. Realtime Database → 規則，把 `database.rules.json` 的內容整份貼上並發布。
5. 專案設定 → 你的應用程式 → 新增網頁應用程式，把設定值貼到 `client/src/firebaseConfig.ts`（`databaseURL` 一定要有）。
6. 部署到 GitHub Pages 後：Authentication → 設定 → 已授權網域，加入 `<你的帳號>.github.io`。

## 部署到 GitHub Pages

1. 建一個 GitHub repo，把這個資料夾 push 到 `main`。
2. repo 的 Settings → Pages → Source 選「GitHub Actions」。
3. 之後每次 push 到 `main`，`.github/workflows/deploy.yml` 會自動測試、建置並發佈。

`vite.config.ts` 用相對路徑（`base: './'`），所以放在 `https://<帳號>.github.io/<repo>/` 也能直接用。
同一份 `client/dist` 也可以放 Netlify 或 Firebase Hosting。

## 連線模式怎麼運作

資料放在 `wallgo/rooms/{房間碼}`：

| 路徑 | 內容 |
| --- | --- |
| `meta` | 房主、人數上限、狀態（lobby / playing） |
| `members/{uid}` | 名字、座位、是否已離開 |
| `presence/{uid}` | 是否在線（斷線時由 Firebase 自動標記） |
| `game` | 版本號 `rev`、棋局狀態 `json`、輪到誰 `turnUid`、這一步的內容 `act` |

- 出手時用 transaction 寫入 `game`：以資料庫裡最新的狀態跑規則引擎，合法才寫入、`rev` 加一。
- 資料庫規則限制：只有房間成員能寫、`rev` 必須剛好加一、一般出手只有 `turnUid` 本人能寫。
- 其他玩家收到新狀態時，會用同一份規則引擎重算一次比對；不一致時畫面會提示棋盤可能被竄改。
- 重新整理或斷線後，同一個瀏覽器會拿回同一個匿名 uid，自動回到原房間與原座位。
- 斷線超過兩分鐘視為離開：由還在線上、最早加入的玩家代為寫入「棋子移除、牆保留」。

沒有伺服器裁判，所以這是「朋友之間夠用」的防護：資料庫規則無法執行完整的棋規，
刻意改程式的人仍可能寫入不合法的狀態（其他人會看到警告，但無法自動還原）。

## 專案結構

```
shared/game.ts     規則引擎：移動、築牆、拆牆、flood fill 領地、計分、玩家離開
shared/ai.ts       AI：領地評估（確定領地＋潛在地盤），困難會多看對手回應與自己下一手
shared/sync.ts     連線同步的純邏輯（打包、驗證）
client/src/        React 介面；online.ts 是 Firebase 同步層
database.rules.json  Realtime Database 安全規則
scripts/           測試
```
