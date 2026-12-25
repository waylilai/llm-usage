---
name: verify
description: >-
  Build the modified program into a runnable version, actively try to break it
  using adversarial edge cases (malformed or oversized inputs, mid-flight
  cancellation/interruption, and duplicate/double execution), and report exact
  steps run, observed results, and raw error output if anything fails. Use after
  code changes, before claiming completion, or whenever the user requests
  verification.
---

# Verify Skill（建置、破壞性實測與證據回報）

驗證任何程式碼修改時，必須嚴格走完以下三個步驟。不可只靠閱讀程式碼推論結果，不可只測正常流程（happy path），也不可隱瞞無法執行或失敗的項目。

---

## 步驟一：先把程式建置成可執行的版本

1. 依專案類型確認並執行實際建置／啟動前置指令（例如 `npm run build`、`npm run vendor`、`npm run dist`、`tsc`、`dotnet build`、`cargo build`、`go build`、`python -m py_compile` 等）。
2. 若專案為直譯式語言且無獨立編譯步驟，至少完成：
   - 所有修改檔案的語法檢查（如 `node --check <file>`）。
   - 確認程式可實際載入或啟動成可執行狀態（例如啟動本地服務、載入模組、或啟動應用程式入口並探測回應）。
3. 確認建置使用的是**剛剛改過的程式碼**（非舊快取或舊產物）。若建置失敗，先記下完整錯誤訊息，不可跳過直接宣稱通過。

---

## 步驟二：主動想辦法弄壞它（破壞性測試）

針對本次改動的功能、API、設定、表單或介面，實際構造並執行下列四類破壞情境（挑與本次修改最相關的入口實測，每類至少覆蓋一項）：

1. **奇怪或非法輸入**
   - 空字串、`null`、`undefined`、錯誤型別（陣列當物件、字串當數字）、`NaN` / `Infinity` / 負數 / 超過上下限的數值。
   - 特殊字元、Unicode／Emoji、HTML／腳本注入字串（如 `<img src=x>`）、壞掉的 JSON、非法 URL 協定（`javascript:`、`file:`）、路徑穿越字元（`../`、`\`）。
2. **超大或極端量體內容**
   - 超長文字、超過上限的 Payload、大量資料列（如數十～數千筆項目）、極窄／極寬視窗尺寸。
   - 驗證是否有正確截斷、拒絕（如 413/400）、分頁或上限保護，不會爆版、卡死或 OOM。
3. **做到一半按取消／中途打斷**
   - 流程中途按取消（Cancel／Esc／關閉視窗／切換頁面）。
   - 網路斷線、逾時、依賴服務不可用或重啟中斷。
   - 確認不會留下半套髒資料、幽靈項目、鎖死按鈕，且遲到的非同步回呼不會覆寫最新狀態。
4. **同一件事連做兩次（重送／併發／冪等性）**
   - 同一個按鈕快速連按兩次、同一個寫入請求同時並發送出兩次、重複套用或重複清除。
   - 確認不會重複建立資料、重複觸發副作用、產生競態條件（race condition）或拋出未處理例外。

此外，執行專案既有的自動化測試（例如 `npm test`），確認未破壞既有行為。

---

## 步驟三：回報驗證結果（含錯誤證據）

完成後，必須提供清楚、誠實、可追溯的驗證摘要，包含以下三個區塊：

```markdown
### 驗證報告

1. **建置與執行項目**
   - 建置指令與產出狀態（例如 `npm run vendor`、`node --check ...`、啟動方式）
   - 執行的測試指令與破壞性測試項目清單

2. **實際觀察到的結果**
   - 奇怪／非法輸入：〈實際測了什麼 → 看到什麼行為〉
   - 超大／極端內容：〈實際測了什麼 → 看到什麼行為〉
   - 中途取消／中斷：〈實際測了什麼 → 看到什麼行為〉
   - 連做兩次／併發：〈實際測了什麼 → 看到什麼行為〉
   - 既有測試回歸：〈通過數／失敗數〉

3. **錯誤與限制（若有）**
   - 任何跑不起來、建置失敗或測試未通過的項目，**必須附上原始錯誤訊息與結束代碼（exit code）**，並標示是程式碼缺陷還是環境限制；不得省略或改寫成通過。
```

---

## 執行紀律

- **不猜測**：未實際跑過的項目，一律標註為「未執行／受限原因」，不可寫成「應該正常」。
- **不破壞使用者真實資料**：破壞性測試一律在暫存目錄（如 `os.tmpdir()`）、隔離設定或 mock 環境中進行，測完清理暫存檔。
- **發現壞掉就記錄並修補**：若在步驟二真的弄壞了程式，記錄重現步驟與錯誤訊息，修好後必須重新跑完步驟一與步驟二確認修復有效。
