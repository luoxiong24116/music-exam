# 音乐中考模拟试题 — 版本更新与 GitHub 使用教程

> 本文档针对你的项目 `luoxiong24116/music-exam` 定制，包含「更新版本 → 上传 GitHub → 从 GitHub 下载」的完整流程。

---

## 一、先说清楚你的仓库是怎么组织的

你的 GitHub 仓库里有这几类东西，它们的上传方式不同，务必区分：

| 内容 | 位置 | 上传方式 | 说明 |
|------|------|----------|------|
| 网站源码（HTML/JS/图片） | 项目根目录 | 普通 git 提交 | 直接 `git push` |
| 音频文件（几百个 mp3，共约 580MB） | `audio/` | **Git LFS** | 已配置好，`git push` 自动走 LFS |
| Windows 安装包 | `installers/` | 普通 git 提交 | 12MB，直接 push |
| Mac 安装包（.dmg，约 736MB） | `desktop/release/` | **不上传** | 已被 .gitignore 排除，只留本地 |

**一句话记住**：日常改代码、改页面，用普通 git 命令即可；音频和安装包体积大，规则已经配好，你无需操心底层细节。

---

## 二、更新新版本并上传到 GitHub（核心流程）

### 场景 A：改了网页代码（最常见）

比如你改了 `student.html`、`teacher.html`、`js/` 里的脚本，或新增了题目图片。在终端执行：

```bash
# 1. 进入项目目录（每次都要先做这步）
cd "/Users/mac/WorkBuddy/音乐中考模拟试题"

# 2. 让 git-lfs 命令可用（因为你的 git-lfs 装在 ~/bin）
export PATH="$HOME/bin:$PATH"

# 3. 把所有改动暂存
git add .

# 4. 提交，写清楚这次改了什么
git commit -m "修改了学生端页面：优化了答题逻辑"

# 5. 推送到 GitHub
git push
```

完成。你的改动就到 GitHub 上了。

### 场景 B：更新了音频文件

和上面完全一样，唯一的区别是 `git add .` 时新音频会自动按 LFS 规则处理（`audio/**` 已配置），`git push` 时音频走 LFS 上传通道。

> ⚠️ 提示：如果一次性新增/修改了很多音频（几十上百 MB），推送会比平时慢一些，耐心等待即可。之前上传 580MB 音频用了约 10 分钟，速度稳定在 1~2 MB/s。

### 场景 C：发布了新版本（要打版本标签）

当你觉得这次改动是一个「正式版本」时，除了推送代码，再打一个版本标签：

```bash
cd "/Users/mac/WorkBuddy/音乐中考模拟试题"
export PATH="$HOME/bin:$PATH"

# 先推送代码
git add .
git commit -m "v1.1 版本：新增XX功能"
git push

# 打标签（版本号按你的习惯递增，如 v1.1、v1.2、v2.0）
git tag -a v1.1 -m "音乐中考模拟试题 v1.1"
git push origin v1.1
```

这样 GitHub 上就有了清晰的版本历史，任何人都能回溯到某个特定版本。

---

## 三、如何从 GitHub 下载

### 方式 1：在你自己的另一台电脑上（继续开发或使用）

```bash
# 克隆整个仓库（含源码 + 音频，音频会自动从 LFS 下载）
git clone https://github.com/luoxiong24116/music-exam.git

# 进入目录
cd music-exam
```

> 因为是**私有**仓库，克隆时 git 会要求认证（弹出浏览器登录 GitHub，或输入 Personal Access Token）。

### 方式 2：只下载某个文件（比如只要 Windows 安装包）

不用克隆整个仓库，直接在网页上操作：

1. 打开 https://github.com/luoxiong24116/music-exam （私有仓库，需先登录你的 GitHub 账号）
2. 进入 `installers/` 文件夹
3. 点击 `音乐中考在线练习系统.exe`
4. 点右上角的 **Download**（下载）按钮

### 方式 3：下载某个特定版本（如 v1.0）

1. 打开仓库页面，点左侧的 **Releases**（如果已创建）或 **Tags**
2. 找到对应版本标签（如 v1.0）
3. 点版本号进入，然后可以下载该版本的代码压缩包（.zip）

> 注：目前你的仓库还没创建正式的 **Release**（发布），只是打了 git 标签。如果你希望提供「一键下载安装包」的发布页，我可以帮你配置 GitHub Release，把 .dmg/.exe 作为附件挂上去，这样别人（或你自己）下载体验会更好。

---

## 四、日常更新的常见问题

### Q1：推送时提示「需要登录」或「认证失败」怎么办？

你的认证凭据（Personal Access Token）存在 macOS 钥匙串里，**有效期 30 天**（大约到 2027 年 1 月中旬）。过期后推送会失败。

**解决方法**：重新生成一个 token 并更新钥匙串：
1. 打开 https://github.com/settings/tokens
2. 点 **Generate new token (classic)**
3. 勾选 **repo** 权限，点生成
4. 复制 token，然后告诉我（或自己在终端执行）：

```bash
printf "protocol=https\nhost=github.com\nusername=luoxiong24116\npassword=你的新token\n" | git credential approve
```

### Q2：提示「git-lfs 未找到」怎么办？

你的 git-lfs 装在 `~/bin`，不在系统默认 PATH 里。每次新开终端窗口，先执行：

```bash
export PATH="$HOME/bin:$PATH"
```

（这个命令已经写进你的 `.zshrc` 了，一般新开的终端会自动生效；如果没生效，手动执行一次即可。）

### Q3：怎么查看当前改了什么、还没提交？

```bash
cd "/Users/mac/WorkBuddy/音乐中考模拟试题"
git status          # 查看有哪些文件改动
git diff            # 查看具体改了什么内容
```

### Q4：不小心提交错了，想撤销？

```bash
# 撤销最近一次提交（改动保留在工作区）
git reset --soft HEAD~1

# 或者撤销某次提交并丢弃改动（慎用）
git reset --hard HEAD~1
```

### Q5：改了之后想回到之前的某个版本？

```bash
# 查看所有历史提交
git log --oneline

# 回到某个版本（如标签 v1.0）
git checkout v1.0
```

---

## 五、给你的「快速命令速查卡」

```bash
# 【每次更新必用】进目录 + 让 lfs 可用
cd "/Users/mac/WorkBuddy/音乐中考模拟试题" && export PATH="$HOME/bin:$PATH"

# 查看状态
git status

# 提交并推送（三步走）
git add .
git commit -m "写清楚改了什么"
git push

# 打版本标签（发正式版本时）
git tag -a v1.1 -m "版本说明" && git push origin v1.1

# 从别处克隆
git clone https://github.com/luoxiong24116/music-exam.git
```

---

## 六、一句话总结

- **改代码/音频/安装包** → `cd` 进目录 → `git add .` → `git commit` → `git push`，搞定。
- **发正式版本** → 上面的步骤后，再多打一个 `git tag` 并推送。
- **下载** → 网页点下载，或另一台电脑 `git clone`。
- **唯一需要留意的** → token 30 天过期后要重新生成。
