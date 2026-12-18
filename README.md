# Git Branch Graph · Git 分支关系图

一个在 Codex 对话里画 Git 分支图的 Skill。用它查看本地与远端分支的分叉、合并，以及哪些提交还没有进入 `dev` 或 `main`。

[下载 v1.0.0 安装包](https://github.com/yinsongming09-cyber/git-branch-graph/releases/download/v1.0.0/git-branch-graph-v1.0.0.zip) · [安装](#安装) · [使用示例](#使用示例) · [版本发布](https://github.com/yinsongming09-cyber/git-branch-graph/releases)

![示例：以 dev 为基线，登录修复已合入，搜索分支仍有两个提交未合入](docs/preview.png)

上图来自模拟仓库 `orbit-demo`。看绿色的 `feature/search`：它曾经合入 `dev`，之后又有两个新提交。所以“合并过”和“当前分支已全部合入”并不是一回事。

## 安装

### 环境要求

- 支持 Skills 的 Codex 环境。**对话内交互图依赖 `visualize` 技能**，本仓库不包含该运行环境。没有它时可通过命令行读取分支数据，生成的 HTML 片段不等于独立网页。
- 安装 Git 和 Node.js，确保终端能执行 `git --version` 和 `node --version`。建议 Node.js 22 或 24，无需 `npm install`。已在 Windows、Node.js 24、Git 2.55 环境测试。
- 远端视图需要本机有相应仓库的读取权限。只看本地分支不需要联网。

### 方法一：让 Codex 安装

在可以使用 `$skill-installer` 的环境中，发送下面这句话：

```text
请用 $skill-installer 安装 https://github.com/yinsongming09-cyber/git-branch-graph/tree/v1.0.0/skills/git-branch-graph
```

### 方法二：下载 ZIP 手动安装

1. 在 [Releases](https://github.com/yinsongming09-cyber/git-branch-graph/releases/latest) 下载 `git-branch-graph-v1.0.0.zip`，不是 GitHub 自动生成的 `Source code` 压缩包。
2. 解压，将整个 `git-branch-graph` 文件夹放进 Codex 的用户技能目录。使用 `$CODEX_HOME/skills` 的环境中，默认是 Windows 的 `%USERPROFILE%\.codex\skills`，或 macOS / Linux 的 `~/.codex/skills`。如果你的环境使用 `~/.agents/skills`，请放到该目录。**选择一个目录即可，不要重复安装。**
3. 确认目录只有一层 `git-branch-graph`，打开新对话，输入 `$git-branch-graph`。若未出现，重新启动 Codex 并检查路径。

```text
skills/
└── git-branch-graph/
    ├── SKILL.md
    ├── agents/openai.yaml
    ├── assets/graph.html
    ├── assets/layout.js
    └── scripts/graph.cjs
```

如果使用 Git 克隆本仓库，请只复制 [skills/git-branch-graph](skills/git-branch-graph) 这个子目录。已有旧版本时，先将旧目录移到技能目录以外备份，再替换为新版本。

## 使用示例

打开目标 Git 仓库，在 Codex 对话中输入任意一行：

```text
$git-branch-graph 展示远端所有分支，以 dev 为基线。
$git-branch-graph 只画本地分支，标出当前分支。
$git-branch-graph 对比本地与 origin 的同名 feature/search 分支，以 origin/dev 为基线。
$git-branch-graph 只比较 main 和 dev，列出 dev 尚未合入 main 的提交。
$git-branch-graph 现在离线，用本地缓存画远端分支图。
```

把分支名换成目标仓库里的真实名称。每次调用重新生成快照，已生成的图不会自动刷新。

### 怎样读图

- **圆点**表示普通提交，**菱形**表示合并提交，双斜线表示省略的历史。宽屏从左向右阅读，窄屏或复杂图从上向下阅读。节点间距不代表时间长短。
- 在交互图中，悬停提交节点查看提交摘要，悬停分支名查看相对基线的领先、落后数。截图本身不可交互。
- **已合入**表示该分支的最新提交已在基线的历史中。**补丁等效**表示检测到了内容等效的补丁，不表示提交哈希相同，也不保证当前文件完全一致。
- **领先**是该分支独有的提交数；**落后**是基线独有的提交数。图中会折叠部分历史，不要用圆点数量计算差异。图不能预测合并冲突。

## 命令行与排查

从本仓库根目录运行以下命令可检查脚本。将 `--repo` 改为目标仓库路径，`--out` 指向一个尚不存在的文件。脚本会输出 JSON 摘要，并写入供可视化环境使用的 HTML 片段。

```sh
node skills/git-branch-graph/scripts/graph.cjs --repo "../my-repo" --scope remote --base dev --out "../branches.html"
```

| 参数 | 作用 |
| --- | --- |
| `--scope remote` / `local` / `both` | 查询真实远端、本地或两者；默认 `remote`。 |
| `--remote upstream` | 指定远端。未指定时优先 `origin`，否则使用唯一远端。 |
| `--base origin/dev` | 选择对比基线。未指定时优先 `dev`，再看默认分支等。 |
| `--only feature/search` | 仅保留指定分支与基线，可重复。混合视图用 `local/分支名` 和 `origin/分支名` 精确区分。 |
| `--cached` | 只用本地远端跟踪引用，可能过期。网络失败不会自动切换成缓存。 |

**分支太多或历史不全？** 单图最多 24 个分支，历史检索窗口最多 18,000 条提交。可重复使用 `--only` 分组查看。浅克隆可能缺失共同祖先，不应据此认定分支未合入。

**隐私与副作用：** 脚本不会切换分支、合并、推送或改写暂存区。查询远端时，若本地缺少必要提交，会从已配置的远端获取 Git 对象，不更新分支或 `FETCH_HEAD`。生成的图和摘要包含仓库名、分支名、提交哈希等信息，图中还有提交说明；分享私有仓库的输出前请先检查内容。
