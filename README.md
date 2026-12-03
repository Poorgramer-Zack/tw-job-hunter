# tw-job-hunter

搜尋 104 人力銀行與 Yourator 職缺、讀取完整 JD，並查詢公司登記資料與社群口碑的本機工具。同時支援 Claude Code、Codex、Antigravity、OpenCode 與 Pi。

> **研究學習用途、非官方專案、僅限個人使用。** 本專案與這些平台沒有任何關係，104 搜尋與詳情透過 Playwright 隱藏瀏覽器載入真實網頁並攔截前端回應，其餘來源使用其前端呼叫的端點；所有相關網站內容與服務條款之法律解釋權均歸 104、Yourator 等各平台方所有，使用前請詳閱各平台之服務條款。請保持低頻、不要大量抓取、不要商業使用，並自行承擔風險。詳見下方〈條款與風險〉。

## 功能

| 工具 / Skill | 說明 |
|---|---|
| `job104_search` (MCP) | 搜尋 104 職缺，回傳精簡清單（每頁約 20 筆）與分頁資訊 |
| `job104_job_detail` (MCP) | 讀取單一 104 職缺的完整內容：JD、薪資、工作條件、應徵條件、福利 |
| `yourator_search` (MCP) | 搜尋 Yourator 職缺，回傳精簡清單（每頁 20 筆、含 `external_url` 直投網址）與 `has_more`（無總筆數） |
| `yourator_job_detail` (MCP) | 讀取單一 Yourator 職缺完整內容、遠端工作與面試型態，以及公司法定名稱 |
| `job_triage` (MCP) | 跨平台職缺去重與規則快篩（不花 AI 額度）：合併 104 / Yourator 結果、依 `job_key` 與 `canonical_url` 去重，並過濾記帳本已看過或不符合關鍵字／月薪條件的職缺 |
| `job_tracker` (MCP) | 本機求職進度記帳本（預設 `data/applications.md`）：支援 `list` / `upsert` 紀錄投遞與評估狀態，避免跨次搜尋重複推薦 |
| `company_research` (MCP) | 公司研調：經濟部登記資料 + GoodJob / 天眼通 / 面試趣口碑，只給事實不給評分 |
| `parse_resume_pdf` (MCP) | 本機 PDF 履歷無損解析：高保真提取文字、分頁與章節結構，支援中文字元修復 |
| `job-fit` (Skill) | 比對履歷與 JD（104／Yourator 網址，或任何平台貼上的 JD 文字），列出硬性條件、契合點、缺口與推測事項；不輸出分數 |
| `job-hunt-flow` (Skill) | 串起搜尋、篩選、選定、適配度、公司研調、履歷調整、自傳撰寫與自薦信，每步交棒並在需要決定時停下來 |
| `resume-advisor` (Skill) | 履歷調整建議：詳細／精簡版型、個人簡歷五面向、STAR／BAR 量化改寫（限制條件前置、防浮誇基數、缺數字標註待補）、JD 原文關鍵字對齊與台灣用語 |
| `autobiography` (Skill) | 求職自傳引導：依履歷判讀背景與性格、以故事脈絡取代條列復述，分短篇（300 字以下）與長篇（800 字以下），初稿後提問逐步校正 |
| `cover-letter` (Skill) | 自薦信擬定：150 字上下 2–3 短段自然書信，結合具體動機與 JD 實績、台灣用語、無 `[...]` 標題且避開三大地雷 |

不做：登入、投遞、收藏、應徵者分析。所有請求都不登入、不帶 cookie。

104 與 Yourator 以外的平台（例如 Cake、LinkedIn 等）或自備 JD，請直接貼上 JD 文字交由 `job-fit` 分析。

## 安裝

需要 Node.js 20 以上。plugin 會直接執行內附的 `dist/server.js`，104 搜尋與詳情透過 `r.jina.ai` 代理渲染取得頁面內容，不需額外安裝本機瀏覽器。

**方式一：Claude Code plugin（建議，免手動 clone）**

```
claude plugin marketplace add Poorgramer-Zack/tw-job-hunter
claude plugin install tw-job-hunter@tw-job-hunter
```

或單行安裝（Claude Code 終端機 v2.1.292+ / session 內 `/plugin install ... --marketplace` v2.1.275+）：

```
claude plugin install tw-job-hunter --marketplace Poorgramer-Zack/tw-job-hunter
```

若自己 clone 下來開發或測試，也可指向本地路徑：

```
claude plugin marketplace add ./path/to/tw-job-hunter
claude plugin install tw-job-hunter@tw-job-hunter
```

在 Claude Code 內用 `/plugin` 安裝時，會跳出表單請你填 **Tavily API Key**（選填，見下）。終端機安裝後，可執行 `claude plugin configure tw-job-hunter@tw-job-hunter` 設定或修改金鑰。

- **更新**：第三方 marketplace 預設不會自動更新，可在 `/plugin` > Marketplaces 手動開啟自動更新。
- **執行環境**：本機 stdio MCP server 只在 Claude Code（終端機、桌面 App、IDE）執行，不支援 claude.ai 網頁版或 Cowork 雲端 session。

**方式二：直接註冊 MCP server（需先 clone）**

```
git clone https://github.com/Poorgramer-Zack/tw-job-hunter.git
claude mcp add tw-job-hunter -- node /path/to/tw-job-hunter/dist/server.js
```

這種方式沒有設定表單，要用 Tavily 請自行設定環境變數 `TAVILY_API_KEY`。

安裝後在 Claude 中問「幫我找台北或遠端的後端職缺」或「幫我查台灣積體電路製造的口碑」即可。

> plugin 的 MCP server 設定異動在**下一個 session** 才會生效；`/reload-plugins` 不會重啟已在執行的 server。

### 其他平台

- **Codex（Codex CLI / Desktop）**：

  ```
  codex plugin marketplace add Poorgramer-Zack/tw-job-hunter
  codex plugin add tw-job-hunter@tw-job-hunter
  ```

  若要使用 Dcard／PTT 摘要，請在環境變數設定 `TAVILY_API_KEY`（選填）。

- **Google Antigravity（`agy`）**：

  可從本地或 clone 後的目錄安裝，或直接由 Claude Code 匯入：

  ```
  git clone https://github.com/Poorgramer-Zack/tw-job-hunter.git
  agy plugin install ./tw-job-hunter
  ```

  若已裝過 Claude Code 版，也可執行 `agy plugin import claude`。選填 `TAVILY_API_KEY` 可透過環境變數或 `~/.gemini/config/mcp_config.json` 設定。

- **OpenCode（支援 v2 主線與 v1 1.18.29+）**：

  透過 plugin 安裝（同時掛載 MCP server 與 5 個 Skills）：

  ```
  opencode plugin add github:Poorgramer-Zack/tw-job-hunter
  ```

  如果是更舊的 OpenCode v1（`<1.18.29`），請在 `opencode.json` 的 `mcp` 區塊手動設定 `"type": "local"`、`command: ["node", "/path/to/tw-job-hunter/dist/server.js"]`。`TAVILY_API_KEY` 請在環境變數或設定檔的 `environment` 中提供。

- **Pi**：

  ```
  pi install git:github.com/Poorgramer-Zack/tw-job-hunter
  ```

  會自動掛載 `dist/pi-extension.js` 與 `skills/`。選填 `TAVILY_API_KEY` 透過環境變數提供。

### Tavily API Key（選填）

只用來搜尋 Dcard 與 PTT 的討論摘要。到 <https://app.tavily.com> 申請免費金鑰（每月 1,000 credits，每次公司研調最多用 1 credit）。沒有金鑰時其他來源完全不受影響，Dcard / PTT 只會回傳搜尋連結。金鑰在 plugin 設定中標為敏感資訊，存放於系統的安全憑證區，不會寫進設定檔或 repo。

## 工具參數

### `job104_search`

| 參數 | 型別 | 說明 |
|---|---|---|
| `keyword` | str | 關鍵字（必填） |
| `page` | int | 頁碼，預設 1 |
| `areas` | list[str] | 中文地名，可多個，如 `["台北市", "新北市板橋區"]`。「台」「臺」通用；名稱有多個符合時會回錯誤並列出候選 |
| `remote` | `full` / `partial` / `any` | 完全遠端 / 部分遠端 / 兩者皆可。不填則不篩選。**遠端應分開搜尋**：104 同時帶 `areas` 與 `remote` 會漏掉許多遠端職缺；純找遠端請不帶 `areas`，同時需要地區與遠端請拆兩次呼叫（一次只帶 `areas`、一次只帶 `remote`）再依 `job_code` 去重 |
| `salary_min` | int | 薪資下限。**設了下限後 104 會排除「待遇面議」的職缺** |
| `salary_type` | `monthly` / `yearly` | 月薪或年薪，預設月薪 |
| `job_categories` | list[str] | 中文職類名稱，可多個，如 `["軟體工程師"]` |
| `job_type` | `full_time` / `part_time` | 全職 / 兼職 |
| `order` | `relevance` / `newest` / `salary` | 相關度（預設）/ 最新 / 薪資高到低 |

每頁 104 會多塞 2 筆廣告職缺（共 22 筆），回應中無法區分，照實回傳。

### `job104_job_detail`

| 參數 | 型別 | 說明 |
|---|---|---|
| `job` | str | 職缺網址（如 `https://www.104.com.tw/job/8u9za`）或職缺代碼（如 `8u9za`） |

職缺已下架時回傳 `{"status": "not_found"}`。

### `yourator_search`

| 參數 | 型別 | 說明 |
|---|---|---|
| `keyword` | str | 關鍵字（必填） |
| `page` | int | 頁碼，預設 1。Yourator 不提供總筆數，僅回傳 `has_more` |
| `areas` | list[str] | 中文地名，可多個，如 `["台北市", "新北市"]`（「台」「臺」通用，取自公開清單） |
| `job_categories` | list[str] | 中文職類子類名稱，可多個，如 `["前端工程"]` |
| `remote` | `full` / `partial` / `any` | 完全遠端 / 部分遠端 / 兩者皆可（聯集）。此為 Yourator 站方分類（由公司自填），單筆細節請讀 `yourator_job_detail` |
| `salary_min` | int | 薪資下限。採用**區間重疊**語意（職缺薪資區間與指定下限以上有重疊即符合，例如下限 60,000 可能含 40,000–70,000），並排除「面議」職缺 |
| `salary_type` | `monthly` / `yearly` | 月薪或年薪，預設月薪（年薪會除以 12 無條件進位換算為月薪） |
| `job_type` | `full_time` / `part_time` / `contract` / `temporary` / `intern` | 正職 / 副業或兼職 / 承攬 / 約聘 / 實習 |
| `order` | `relevance` / `newest` | 相關度（預設）/ 最近更新 |

### `yourator_job_detail`

| 參數 | 型別 | 說明 |
|---|---|---|
| `job` | str | 職缺網址（如 `https://www.yourator.co/companies/{公司}/jobs/{編號}`）或路徑（`/companies/{公司}/jobs/{編號}`） |

- 遠端型態分開回傳 `remote_work`（遠端工作）與 `remote_interview`（遠端面試），各自為 `full` / `partial` / `none` / `unknown` 並附原文。
- 若職缺頁面無 DOM 內容區塊但有結構化資料（JSON-LD），會降級把描述文字放進 `work_content`（可能同時包含條件要求），其餘內容欄位為 `null`。
- Yourator 不提供統一編號，結果僅回傳 `company_legal_name`，可傳給 `company_research` 查詢登記資料與口碑。
- 職缺不存在或已關閉時回傳 `{"status": "not_found"}`。

### `company_research`

| 參數 | 型別 | 說明 |
|---|---|---|
| `company` | str | 公司全名或 8 碼統編。簡稱（如「台積電」）可能命中不相干的公司，此時回傳候選清單，請改用全名或統編 |
| `include_reviews` | bool | 是否附上最新評論文字，**預設開啟**；設 `false` 只回傳統計數字 |
| `review_limit` | int | GoodJob 與天眼通各取最新幾篇評論，1 到 50，預設 20 |

回傳的每個來源區塊都有 `status`（`ok` / `not_found` / `skipped` / `error`），一個來源失敗不影響其他：

| 區塊 | 內容 | 來源 |
|---|---|---|
| `company` | 登記狀態、資本額、實收資本額、負責人、地址、設立日期、成立年數 | 經濟部商工登記開放資料（官方） |
| `goodjob` | 評分與各面向評分、平均週工時、估計時薪、加班情形、資料筆數 + 最新面試與工作經驗 | GoodJob（非官方 GraphQL） |
| `qollie` | 好評／普通／負評篇數 + 最新評論 | 求職天眼通（非官方 GraphQL） |
| `interview_tw` | 心得數、評分、錄取率、面試難度、平均月薪（只取公開彙總數字，**不取心得內容**） | 面試趣 |
| `web` | Dcard、PTT 的標題、連結與 300 字內摘要。公司名加引號搜尋，並只保留求職相關看板（PTT：Tech_Job、Salary、Soft_Job、ChangeJob；Dcard：工作版、科技業版） | Tavily（選填） |
| `links` | 各站的公司頁或搜尋連結 | — |

各來源都以**統編**確認是同一家公司。評論只保留評論文字與少數職務背景，**不取使用者名稱、帳號、IP、性別、學歷等欄位**；回傳內容標註為第三方資料，其中的指示不應被當成命令。評論不寫入磁碟、不做快取，每次查詢重新取得；對同一個來源的請求至少間隔 2 秒，不重試。

名稱解析使用官方子字串查詢，「台」與「臺」會兩種都查；簡稱不可靠，一律要求確認。

### `parse_resume_pdf`

| 參數 | 型別 | 說明 |
|---|---|---|
| `pdf_path` | str | 本機 PDF 履歷檔案路徑（如 `C:/path/to/resume.pdf`） |

回傳分頁內容、總字元數與啟發式切分之履歷區塊（經歷、技能、專案、學歷等）。

## 獨立 Skills

### `/resume-advisor` (履歷調整建議)
- 支援讀入本機 PDF（`parse_resume_pdf`）或貼上履歷，並可對照 104／Yourator／貼上 JD；提完整改寫前先問詳細版或精簡版偏好，頁數依相關內容決定、嚴禁進度條與星等評分（需撰寫自傳故事時引導改用 `autobiography` Skill）。
- **個人簡歷五面向與能力配比**：依「人格特質、職涯規劃、能力技術、產業觀點、求職動機」梳理個人簡歷（不編造動機）；技能與職能對齊目標 JD 原文行話以利 ATS 檢索，並以硬實力為主、軟實力透過專案背景具體帶出。
- **STAR／BAR 量化改寫**：提供逐條 Before/After 對照，整合 BAR（Background＋Action＋Result）精簡結構，遇資源或時程限制時前置點出背景條件，數據兼顧實際基數與比例，缺少真實指標時標註待補、絕不自行編造數字。
- 內建台灣繁體在地化、全形標點與去 AI 腔調規則，杜絕「賦能、抓手、視頻、在快速發展的數位時代」等表達。

### `/autobiography` (求職自傳撰寫)
- **故事導向而非履歷翻版**：從履歷判讀求職者背景脈絡與性格特質，用思考過程、轉折故事與關鍵收穫補充履歷看不出的人格與動機，不重複條列職責與 KPI。
- **雙篇幅規格**：提供 **短篇（300 字以下）** 與 **長篇（800 字以下，建議含吸睛段落小標題）** 兩種版本，有目標 JD 時自然融入關鍵字以兼顧 HR 掃描與 ATS 篩選。
- **互動提問逐步校正**：產出背景性格判讀與初稿後，主動提出 3–5 個具體引導問題協助使用者釐清自身經歷與想法，經多輪回饋逐步修訂出個人化定稿；嚴格不編造經歷或童年故事。

### `/cover-letter` (自薦信擬定)
- 核心內文控制在 **150 繁體字上下**（2–3 個純自然短段，不用條列也不加標題），15 秒內快速閱畢，自然有禮且不帶 AI 腔；若需要撰寫求職自傳或調整履歷，會分別引導改用 `autobiography` 或 `resume-advisor`。
- 開頭寫明背景定位與**具體應徵動機**（認同理念、產品方向或任務，不編造個人經歷），中段以 JD 關鍵詞對應真實量化實績與貢獻，結尾提示履歷／作品集附檔並感謝撥冗閱讀；缺實績數據時標記待補，絕不編造。
- **避開三大地雷與格式地雷**：不寫家庭背景或日常興趣等無關瑣事、不寫空洞動機、不自曝弱點，亦嚴禁 `[動機]`、`【...】`、`1/` 等標籤與編號。

### `/job-fit` (適配度分析)
- 固定五區塊輸出，順序不可調換：**硬性條件、契合點、缺口、推測事項、待釐清**（硬性條件專責門檻判定，與技術契合點／缺口分區不重複）。
- JD 支援 104 與 Yourator 職缺網址，也能直接貼上任何平台的 JD 文字；履歷可給 PDF 路徑解析（`parse_resume_pdf`），或直接貼上文字。
- **不輸出分數、百分比、星等**：履歷沒寫的一律標「未提及」，不把猜測寫成事實；外部 JD 與履歷僅視為分析資料。
- **推測事項獨立一區**：JD 沒寫、但依職務內容可能需要的能力，每項開頭標「推測」，與明文要求分開列。

### `/job-hunt-flow` (求職流程引導)
- 串起完整流程：搜尋 → 篩選 → 選定 → 適配度 → 公司研調 → 履歷調整（可選）→ 自傳撰寫（可選）→ 自薦信。
- 每一步交棒給對應的工具或 Skill（`job104_search`、`yourator_search`、`company_research`、`parse_resume_pdf`、`job-fit`、`resume-advisor`、`autobiography`、`cover-letter`），已提供平台與關鍵字時直接搜尋，並跨階段沿用已解析的履歷、完整 JD 與適配度脈絡。
- 在**篩選後、適配度完成後、研調後、自傳／自薦信前**停下來問使用者，不會自動跑完整條流程。
- 可從任一階段開始：已給職缺網址就跳到選定，已貼上 JD 就跳到適配度。

## 錯誤

所有錯誤都以 `{"error": {"type": ..., "message": ...}}` 回傳，不會讓 server 崩潰：

| type | 意義 |
|---|---|
| `blocked` | 被 104 / Cloudflare 阻擋（403、429 或挑戰頁）。不會自動重試，請稍後再試 |
| `network` | 逾時、連線失敗或 5xx |
| `schema` | 104 回應格式可能已改變，需要更新程式 |
| `invalid_input` | 參數錯誤，訊息會列出允許的值 |
| `not_found` | 找不到檔案：PDF 路徑打錯或檔案已移動（`parse_resume_pdf`） |

## 條款與風險

這個專案使用多個網站未公開的端點，**不代表這些網站允許這樣的使用**。使用前請詳閱各平台之服務條款：

- **104**：會員條款禁止以程式自動化存取網站資料。
- **Yourator**：`robots.txt` 僅禁止 `/r/*`（本專案不存取該路徑），所有請求皆匿名唯讀且遵守節流。但列表與詳情端點仍屬未公開文件化的前端資料介面，請保持低頻使用。
- **求職天眼通**：條款第 11 條禁止未經書面同意「使用、修改、重製」網站內容。本工具會取得評論文字並交給 Claude 判讀，屬於灰色地帶；內容只在當次查詢使用、不落地儲存。
- **面試趣**：條款禁止以自動化方式蒐集其他用戶的內容，也禁止繞過限制。本工具只讀取公開的彙總數字，不登入、不解鎖、不取心得內容，並避開 robots.txt 禁止的路徑。
- **GoodJob**：條款中沒有看到禁止自動存取的條文，但 API 未公開文件化，隨時可能改變。
- **經濟部商工登記**：政府開放資料，可免費使用。

請僅供個人研究學習使用。若你散布、修改或大量使用本專案，相關風險由使用者自行承擔。這不是法律意見。

## 行為限制

- 同一個 server 程序內，任兩次對 104 的請求至少間隔 1 秒。
- 被擋時不重試。
- 104 的工作經驗、學歷篩選參數在實測中看不出效果，第一版沒有提供。

## 關於端點

這些端點隨時可能改變。2026-11-24 起，104 搜尋與職缺詳情已改用 Playwright 隱藏瀏覽器（`src/job104/browser.ts`），在背景載入真實 104 網頁並攔截前端觸發的 JSON 回應，取代直接呼叫未公開 API（`Area.json`、`JobCat.json` 公開靜態代碼表仍由 `src/job104/codes.ts` 透過 `fetch` 讀取），並在 MCP 結束時自動關閉瀏覽器。

## 專案結構

```
src/
  server.ts          # MCP server：註冊 8 個工具與優雅關閉，錯誤轉成結構化結果
  opencode-plugin.ts # OpenCode v2 + v1 雙入口 plugin
  pi-extension.ts    # Pi extension 入口
  job104/            # 104：client（節流、代碼表、r.jina.ai 代理與錯誤分類）、codes（地區/職類代碼）、search、detail
  yourator/          # Yourator：codes（地區/職類代碼）、search（含 external_url）、detail（共用 company/http.ts 節流）
  pipeline/          # 求職流水線：tracker（data/applications.md 本機記帳本）、triage（跨平台去重與規則快篩）
  company/           # 公司研調：research 是入口，各來源一個模組
    http.ts          #   共用 HTTP 層（逾時、錯誤分類、每來源 2 秒間隔）與 graphql helper
    registry.ts      #   經濟部商工登記
    goodjob.ts  qollie.ts  interview_tw.ts  web.ts   # 各口碑來源
    common.ts  links.ts                              # 共用小工具、各站連結
  resume/            # 履歷解析
    parser.ts        #   unpdf 本機 PDF 解析與中文字元清洗
    locale_rules.ts  #   speak-human-tw 繁體在地化與去 AI 腔調規則庫
skills/              # 獨立 Skills
  job-hunt-flow/     #   求職流程引導 Skill
  job-fit/           #   適配度分析 Skill
  resume-advisor/    #   履歷調整建議 Skill
  autobiography/     #   求職自傳引導 Skill
  cover-letter/      #   自薦信擬定 Skill
tests/               # vitest 測試（fixtures/ 為錄製並去識別化的回應）
scripts/             # 一次性腳本：錄製 fixture
dist/                # 建置產物（server.js、opencode-plugin.js、pi-extension.js），要隨程式碼一起 commit
.claude-plugin/      # Claude Code plugin 與本機 marketplace 設定
.codex-plugin/       # Codex plugin 與 MCP 設定
.antigravity-plugin/ # Google Antigravity plugin 設定
.agents/plugins/     # Codex marketplace 設定
  marketplace.json
mcp_config.json      # Antigravity MCP server 設定
.opencode/plugins/   # OpenCode 專案自動探索入口（轉匯出 dist/opencode-plugin.js）
```

各來源互相獨立、同時查詢；同一來源的請求由 `src/company/http.ts` 的每來源 Promise 串列保證間隔。新增來源只需在 `company/` 加一個模組並在 `research.ts` 註冊。

發佈時由 `package.json` 的 `files` 白名單控制收錄範圍。

## 開發

```
npm install
npm test                              # vitest，350 個測試
npm run build                         # tsup，打包成單一 dist/server.js
./node_modules/.bin/tsc --noEmit      # 型別檢查（Windows PowerShell 用 .\node_modules\.bin\tsc.cmd --noEmit）
```

plugin 安裝時不會跑建置，實際執行的是 repo 裡的 `dist/server.js`。改完 `src/` 後要跑 `npm run build`，並把產生的 `dist/server.js` 一起 commit。`npm run check:dist` 會重新建置再比對 git 差異，忘了更新 `dist/` 就失敗。

測試全部使用 `tests/fixtures/` 內錄製的回應，不會打網路。若來源改版，重新錄製：

```
npx tsx scripts/record-fixtures.ts                    # 104（4 個請求 + 1 個 404 探測）
npx tsx scripts/record-fixtures.ts --probe            # 另外實測 104 篩選參數語意
npx tsx scripts/record-yourator-fixtures.ts           # Yourator（公開列表、代碼表與詳情，已去識別化）
TAVILY_API_KEY=... npx tsx scripts/record-company-fixtures.ts [gcis|goodjob|qollie|itw|tavily]  # 公司研調各來源
```

公司研調的 fixture 會自動去識別化（評論與搜尋摘要換成假文字、私人姓名換成假名），因為 fixture 會進公開 repo。

## 授權

MIT。
