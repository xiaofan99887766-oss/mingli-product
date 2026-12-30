# 命书（工作标题）· 八字排盘与命书生成

> 线上地址：**待部署**（部署状态与卡点见 VALIDATION3.md 第五节；仓库推送就绪后开启 GitHub Pages 即可上线）
> 产品名「命书」为工作标题，待用户拍板后替换（标题位置：index.html 的 `.site-title` 与 `<title>`）。

测试期间免费，不设任何购买入口与付费流程（用户 2026-12-30 拍板：先不收费）。

## 这是什么

把一、二期的 Python 排盘/规则引擎移植到浏览器端的静态站（GitHub Pages）：

- 输入公历或农历出生信息、性别、出生地（主要城市经度下拉＋手动经度），可选子时口径；
- 排盘：节气精确到分定月柱、真太阳时（经度校正＋均时差）、晚子时换日（可切换口径），
  临界数据（时辰边界/节气交界/双口径不一致/晚子时）先弹存疑提示再出结果；
- 结果页：四柱表（干支、十神、藏干本气中气余气、空亡、纳音、十二长生）、大运时间线、
  旺衰账明细与定档（v2 定版权重）、日干意向命中、13 章命书报告；
- 报告只写已定版规则能支撑的内容，未定版章节标「规则待补」，零编造断语；
  报告生成后自动过硬约束校验（年份—大运对应、禁忌表述、健康声明等），可打印/存 PDF 或下载 Markdown。
- 全部计算在访问者浏览器本地完成，不发送、不保存任何出生信息。

## 技术与口径

- `js/engine.js`：排盘引擎，与 Python 版（上层目录 src/paipan/）逐项同口径；
  节气时刻、日柱与农历换算用 lunar-javascript v1.8.3（MIT 许可，寿星历算法系，`js/lunar.js` 为其官方 UMD 构建）。
- `js/rules.js`：十神、旺衰打分（v2 定版，v1 保留可复算）、十八步第一/二步。
- `js/report.js`：13 章报告生成＋硬约束校验器，与 Python 版逐字对拍一致（见 VALIDATION3.md）。
- 视觉：深墨底、金框、行楷标题（字体 MaShanZheng，Google Fonts 开源字体），日柱朱砂点，
  参照精装版说明书图样风格，不照搬任何竞品界面。

## 复验

    node tools/validate_js.js <基准JSON路径> --fixture <Python对拍夹具> --pyreports <Python报告目录>

基准与夹具均为仓库外文件（基准含真实盘面，只许本地临时比对，禁止入库）；
仓库内测试数据全部为虚构构造数据（tests/test_pans.json 等）。结果见 VALIDATION3.md。

## 隐私红线

本仓库与站点只许虚构/构造数据。真实姓名、出生信息、盘面、实情一律不许进入
任何文件（含提交历史、注释、测试夹具）。站点本身不收集、不上传用户输入。

## 部署（待凭据就绪后执行）

    # 在本仓库目录
    gh repo create mingli-product --public --source=. --push
    gh api repos/{owner}/mingli-product/pages -X POST -f 'source[branch]=main' -f 'source[path]=/'

或在仓库 Settings → Pages 选择 main 分支根目录。开启后把线上 URL 补回本文件顶部与 VALIDATION3.md。
