# 交接文件：LLM 能量站（llm-usage-widget）

> 給接手開發的 Codex／工程師。請先讀完「1. 先看這裡」和「7. 已知問題與未驗證項目」，再動手。
> 專案資料夾：`C:\Users\wen1_lai\Downloads\Pegasus\llm-usage-widget-v1.44`（版本 `1.45.0`，資料夾名稱沿用舊版號）。

## 1. 先看這裡

- **這是使用者實際在跑的那一份。** 另有一份舊副本 `C:\Users\wen1_lai\Downloads\llm-usage-widget-v1.44`，**不要改**（使用者不用）。曾經改錯過一次。
- 沒有 git。每次大改前我都把檔案備份到 `.backup-before-*` 資料夾（見第 8 節）。接手後建議先 `git init` 並提交一次。
- 使用者說中文；回覆要用中文。使用者偏好簡短、簡單、主動語態的句子（STE100 風格）。
- 驗證方式：`npm test`（見第 3 節）加瀏覽器示範模式 `?demo=1`（見第 3 節）。**測試只覆蓋「方塊後備路徑」，覆蓋不到 GLB 路徑**，GLB 一定要用瀏覽器看。
- 不要把「代理說沒問題」當成驗證。這次有 4 個代理改了場景檔，我都用瀏覽器重看過。

## 2. 專案是什麼

Electron 桌面小工具＋網頁版，監控：
1. 訂閱額度（Claude／Codex／Grok…）。
2. 使用者自訂的 API 健康度（`/api/monitors`）。
3. 本機 AI Session（Claude Code 等）的活動（「AI 員工」）。

網頁版有 3D「監控島」（Three.js 0.160，CSS2DRenderer）。每個「系統別」是一座島／一個區域，裡面放 API 建物；中央是「能量站」（hub）。場景可換主題（場景包）：浮島、咖啡廳、辦公室、夜市、機場、遊樂園。

主要檔案：
| 檔案 | 用途 |
|---|---|
| `main.js`、`preload.js` | Electron 主程序；本機 HTTP 伺服器在 `127.0.0.1:3939` |
| `providers.js`、`monitors.js`、`insights.js`、`agents.js`、`token-usage.js`、`cost.js` … | 後端資料 |
| `web/index.html` | 網頁入口，importmap 指向 three@0.160.0（vendor 在 `web/vendor/three`） |
| `web/api-side.js`、`web/api-side.css` | 下方「API 監控」卡片（**本次改成「每島一張卡片」**） |
| `web/dashboard.js`、`web/dashboard.css` | 儀表板工具列、精簡表格（**本次移除了「帳號選用與預算」**） |
| `web/island/island.js` | 3D 場景引擎（約 2300 行）：建島、hub、機器人、光影、動畫 |
| `web/island/crew.js` | 機器人（AI 員工）與居民行為 |
| `web/island/scenes/*.js` | 場景包：`island.js`（預設浮島）、`cafe.js`、`office.js`、`market.js`、`airport.js`、`park.js` |
| `web/island/assets/furniture/*.glb` | GLB 家具（本次新增，見第 6 節） |
| `test-v144.js` | 場景包測試（`vm` 載入場景檔，用真的 `three`） |

## 3. 開發、測試、驗證

```
npm install            # postinstall 會跑 vendor-assets.js
npm start              # 開桌面版
npm test               # 全部測試；成功時 exit code 0
```

`npm test` 的場景部分：`v1.44 場景包：28 項檢查通過（6 個場景）`。

**瀏覽器驗證（不開 Electron）**：用任一靜態伺服器提供 `web/`，開 `http://127.0.0.1:<port>/index.html?demo=1`。示範模式每系統最多 5 支 API、4 個機器人。範例伺服器（我用過）：

```js
// node static-server.cjs web 8090
const http=require('http'),fs=require('fs'),path=require('path');
const root=path.resolve(process.argv[2]),port=Number(process.argv[3]||8088);
const T={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.json':'application/json','.png':'image/png','.glb':'model/gltf-binary','.svg':'image/svg+xml'};
http.createServer((q,s)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';const f=path.join(root,p);if(!f.startsWith(root)){s.writeHead(403);return s.end();}
fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);return s.end('not found');}s.writeHead(200,{'Content-Type':T[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});s.end(d);});}).listen(port,'127.0.0.1');
```

瀏覽器內的小技巧（用 DevTools／自動化工具）：
- 切場景：反覆點 `document.querySelector('[data-act="scene"]')`，順序是 浮島 → 咖啡廳 → 辦公室 → 夜市 → 機場 → 遊樂園（會記在 localStorage `island-scene`，也可用網址 `?scene=office`）。
- 切白天：點文字為「白天」的按鈕。
- 飛到某座島：`window.dispatchEvent(new CustomEvent('island-focus',{detail:'ROG'}))`（示範資料的系統名：OneCMS、AI Agent、ROG、ENW、BrainHub、ProArt）。
- 放大：點 3D 區右側「+」。
- 抓警告：覆寫 `console.warn`，並監聽 `window.onerror`。載入 GLB 成功時 console 會印 `[家具] 載入 N/43 個 GLB 模型`（我實測時這行印在我掛 hook 之前，沒看到；可用 `?` 重新整理前先掛，或直接看畫面）。

## 4. 場景包介面（`window.IslandScenes.<id>`）

欄位（都可省略，省略就用 `island.js` 內建浮島外觀）：`id, name, icon, brand{title,blurb}, terms{system,hub}, minutes, agentHome, world{…}, pad{tex,lip,seam,noLip,noBand,noPath,noPlaza,underside…}, layout{shape,plate,spacing,links,groundFlush,groundDrop,cells,maxApis}, assemble, apiArch[], core, decorate, flag, beacon, hub{…}, server, bot, packet, crew{stations,titles,lines}`。完整說明在 `cafe.js` 開頭註解。

零件寫法：`P(base, kind, [x,y,z], [sx,sy,sz], rotY, color, glowName?)`。`kind`：`box rbox cyl sphere ico dome hip torus prism`。`glowName`：`amber orange pink blue red green white violet cyan yellow`（夜晚亮度跟著時間）。所有零件最後合併成少量 draw call（`makeKit`）。

### 本次新增／改動的欄位（重要）

- `layout.maxApis`（整數，目前所有場景都是 **6**）：每個系統最多畫 6 支 API，**超過的仍然監控，只是不畫**；島的名牌會加「+N 未畫出」。實作在 `island.js` 的 `visibleApis(apis, cap)`。
- `hub.noTanks: true`：中央不畫能量槽，改畫「額度螢幕」。
- `hub.screens: { max: 4, at(i, n) → {x,y,z,w,h,yaw} }`：每個訂閱帳號一塊動態螢幕（canvas 貼圖，低於 15% 紅色閃爍）。座標是 **hub 中心座標**，`y` 是離地高度。實作在 `island.js` 的 `rebuildScreens`。畫螢幕失敗會退回能量槽。
- `hub.seats: { count: 12, at(k) → {x,z,yaw} }`：機器人在中央的座位。`crew.js` 的 `slotPos` 會用它。
- `agentHome: 'hub'`：AI 員工機器人**只待在中央**，不跑到各系統島（`crew.js` 的 `islandFor` 在此時回傳 null；職務與反應需要 `b.sys` 非 null，所以自動略過）。
- `hub.addon(P, B, H)`（只有預設浮島用）：接在內建能量站外觀後面再畫東西。
- 座標系：**hub 中心座標** vs **`hub.body` 本地座標**差 `z = -0.45`（body 原點在 `z=-0.45`）。在 body 裡畫座位要用 `z + 0.45`。
- 其他 4 個矩形場景（咖啡廳、夜市、機場、遊樂園）的 `hub.body` 都用同一個包裝：檔尾 `SCENE.hub.body = (P,B,H)=>{ ob(P,B,H); monitorRoom(P,B); }`，`monitorRoom` 畫後牆與 12 個座位。**不要改 `SEATS/seatAt/screenAt` 與這個包裝**，除非你同時改測試。
- 區域形狀：矩形場景的區域是 `plate: {w,d}` × `ISLE(1.3)`；`makeShape` 在 `island.js`。

### 「島與島之間不要有空隙」

所有場景 `layout.spacing = 1.0`、`links: false`、`pad.seam = 0.01`（浮島：`spacing 1.0, links false`）。`spacing 1.0` 表示區域緊貼。

## 5. 本次工作紀錄（時間序）

1. **AI 辦公室監控室**：每個監控分類是一間會議室，最多 6 支 API（電腦或商品造型）；中央改成「LLM 監控室」，動態額度螢幕取代能量槽，機器人坐在座位。
2. **誤改舊副本**：一開始改到錯的資料夾，使用者抱怨「機器人跑到 ASUS 辦公室」。我備份 v1.45 的檔案，用 `git merge-file` 做三方合併（三份檔案先正規化成 LF，合併後寫回 CRLF），修好。
3. **全部場景套用**（浮島、咖啡廳、夜市、機場、遊樂園）：同一套 maxApis／noTanks／screens／seats／agentHome，造型配合主題；`test-v144.js` 把原本「只有辦公室」的檢查改成**所有場景**都檢查。
4. **移除網頁「帳號選用與預算」區塊**（`web/dashboard.js`；`test-ui.js` 對應檢查已刪）。
5. **API 分類改成島卡片**（`web/api-side.js/.css`）：每個系統一張卡片，顯示狀態、需注意數、平均成功率、最慢 P95，列出最多 6 支 API；「🏝️ 看島」按鈕。列上保留 `class="api-card"`＋`data-id`，因為 `dashboard.js` 的篩選用它。
6. **無空隙＋細修**：辦公室做成一整棟樓（暖木地板、地毯、護牆板、壁燈、家具）；每個場景再加一輪細節（工位、貼圖、hub 建築、裝飾）。細節用「疊加層」寫法：`ARCH.forEach((fn,i)=>{ARCH[i]=(P,B)=>{const h=fn(P,B); if(DETAIL[i]) DETAIL[i](P,B); return h;};})`，不改原本造型與回傳高度。
7. **GLB 家具**：下載 CC0 家具包，加進 `island.js` 的載入功能與 `P.glb`，辦公室與其他 5 個場景改用（見第 6 節）。

## 6. GLB 家具系統

- 來源：Eclair Assets 在 itch.io 的「Furniture Kit GLB Pack」（Kenney Furniture Kit 2.0 的 GLB 重新打包）。授權 **CC0**。授權檔在 `web/island/assets/furniture/License_Kenney.txt`。我只複製了 43 個模型（約 584 KB），原始 zip 與全部 140 個模型在暫存資料夾（可能已被清掉）。需要更多模型時，可再從同一頁下載（itch.io 免費下載流程：POST 頁面的 `/download_url` → 取得下載頁 → POST `/file/<upload_id>`，URL 60 秒內有效）。**kenney.nl 在這台機器被公司政策擋住（瀏覽器），且命令列回 403；不要繞過。**
- 載入：`island.js` 的 `loadFurniture()`（頂層 `await`）。每個 GLB 的每個材質變成一個「零件」（`prepared['glb:<name>:<i>']`），顏色取自材質 `baseColor`。模型被「底面貼地、腳印置中」。**模型正面朝 +z**。
- 使用：場景裡任何收到 `P` 的函式都可以呼叫
  `P.glb(base, name, [x,y,z], scale, rotY, tint)`（回傳 `true`＝已畫、`false`＝沒載入，這時要畫原本的方塊）；`scale` 可為數字或 `[sx,sy,sz]`；`tint` 是 `{材質名: '#hex'}`，例如椅子 `{carpet: '#3b4a6b'}`。`P.glbSize(name)` 回傳原始尺寸或 `null`。
- **後備路徑是必要的**：直接雙擊 HTML（`file://`）或檔案不在時 `furn` 是空的；測試用的假 `P` 也沒有 `.glb`。所以每個 GLB 呼叫都要有方塊版本後備。
- 可用模型（43 個）：`desk deskCorner chairDesk chair computerScreen laptop computerKeyboard computerMouse lampRoundTable lampRoundFloor lampSquareFloor lampSquareTable lampWall pottedPlant plantSmall1 plantSmall2 plantSmall3 books bookcaseClosed bookcaseClosedWide bookcaseOpen bookcaseOpenLow rugRectangle rugRound loungeSofa loungeSofaLong loungeChair loungeDesignSofa tableCoffee table tableRound cabinetTelevision speaker speakerSmall radio trashcan sideTable sideTableDrawers coatRackStanding benchCushion stoolBar stoolBarSquare televisionModern`。要新增，就把檔案放進該資料夾並加到 `island.js` 的 `FURN_FILES`。
- 材質名（用於 `tint`）舉例：`desk`＝`wood/metal`；`chairDesk`＝`metalMedium/carpet`；`loungeSofa`＝`carpet/wood`；`pottedPlant`＝`wood/woodDark/plant`。

## 7. 已知問題與未驗證項目（接手先看）

- **畫質上限**：這套素材是 2018 年低多邊形風格；使用者拿一張 Threads 的寫實像素風辦公室圖當範本（連結在使用者對話中），目前達不到。使用者說過「畫質太粗糙」。若要再提升，方向是：更多／更好的 CC0 素材（需使用者同意下載）、後處理（SSAO、柔光、暖色調色）、更精細的房間配置。
- 沒有在 **Electron 桌面版**實測 GLB 載入（只在瀏覽器示範模式）。載入走相對路徑 `island/assets/furniture/<name>.glb`。
- 沒有用**真實的 Claude Code Session** 測過新場景（只用示範資料的 4 個機器人）。
- 沒驗證「**+N 未畫出**」（示範資料每系統最多 5 支，不會超過 6）。可在 `web/config.js` 的示範資料加到 7 支以上來看。
- 沒驗證**手機寬度**排版（API 島卡片、整頁）。
- 夜市的島緣桌、收音機、遊樂園長椅的**朝向**只看過整體畫面，沒逐一近看。
- `hub.body` 零件數接近測試上限 220：夜市約 191、機場 212、遊樂園 210（含 `monitorRoom` 約 90）。這是**測試用假 `P` 算出的方塊零件數**；GLB 不計入。
- 浮島（預設）場景的 `hub.addon` 只加了座位與牆面；中央建築沿用 `island.js` 內建外觀。
- 辦公室的 `emptyCells` 休息區（`assemble` 內）仍是方塊版沙發。
- 機器人造型沒改。

## 8. 備份位置（回復用）

專案根目錄 `.backup-before-all-scenes\`：
`island.js`、`crew.js`、`test-v144.js`、`scenes\`（所有場景的原始版）、`scenes-tight\`、各檔 `*-before-*.js`（`office-before-warm/detail/hub-detail/glb/glb2`、`cafe/market/airport/park-before-fine`、`*-before-glb`、`island-before-glb.js`、`island-scene-before-*.js`）、`dashboard.js`、`dashboard.css`、`test-ui.js`、`api-side.js`、`api-side.css`。
更早的備份：`.backup-before-ai-office\`（合併前的 `island.js crew.js office.js test-v144.js`）。

## 9. 陷阱（我踩過的）

- **換行格式不一致**：`market.js` 是 CRLF，`island.js`（引擎）可能是 CRLF，多數場景檔是 LF。用腳本改檔時，先偵測 `\r\n`、正規化成 `\n`、改完再寫回原格式。
- **Bash heredoc 引號**：含 `'`、`${}`、反引號的長 JS 用 heredoc 容易解析失敗。改成把修補腳本寫成 `.cjs` 檔再執行。
- **註解吃掉程式**：`office.js` 曾有一行 `// 飲水機    plant(...)` 把盆栽呼叫吃進註解；改檔時小心行尾註解。
- **多個代理改同一個暫存檔會互相覆蓋**：平行派工時，每個代理要用自己的暫存子資料夾。
- `npm test` 內有 `grep` 式檢查：`test-v144.js` 要求 `island.js` 含 `visibleApis maxApis HC.noTanks HC.screens o.tick 後牆螢幕`，`crew.js` 含 `agentHome hub.seats`。改動這些字樣會讓測試失敗。
- `layout.spacing` 在 `test-v144.js` 被檢查必須在 1.0～1.5；`layout.cells(n)` 對 `n = 1,3,6,10,14` 都要回傳 ≥ n 個互不重疊且在區域內的點。
- 浮島（預設）場景：`layout: { maxApis: 6, spacing: 1.0, links: false }` 沒有 `shape`，所以仍是六角形；`makeShape` 只在 `shape === 'rect'` 時用矩形。
- 公司政策擋了 `kenney.nl`。需要新素材時，請先問使用者再下載（要列出檔名、來源、大小）。下載檔放在新的空資料夾，不要執行裡面的檔案。

## 10. 建議的下一步

1. `git init` 並提交目前狀態。
2. 用真實資料與 Electron 實機看一遍 6 個場景，特別是 GLB 家具的位置與方向。
3. 與使用者確認「畫質」目標：要不要找更高品質的素材（人物、辦公室整套），或加後處理。
4. 補測試：為 GLB 路徑加一個「假 `P.glb` 回傳 true」的測試（咖啡廳代理曾手動這樣驗證過），避免 GLB 呼叫的簽名被改壞。
5. 補 `+N 未畫出` 的示範資料與手機寬度檢查。
