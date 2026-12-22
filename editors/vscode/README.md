# Yan language support for VS Code

提供 `.yan` 文件的 TextMate 语法高亮、括号配对与行注释（`#`）。

## 本地安装

1. 将 `editors/vscode` 目录复制（或软链接）到本机扩展目录：
   - macOS/Linux：`~/.vscode/extensions/yan-language-0.8.0`
   - Windows：`%USERPROFILE%\.vscode\extensions\yan-language-0.8.0`
2. 重启 VS Code，打开任意 `.yan` 文件即可。

若安装过 `vsce`，也可在 `editors/vscode` 执行 `vsce package` 生成 `.vsix` 后通过“从 VSIX 安装”安装。

## 高亮范围

- 定义与调用：`词《…》`、`公词《…》`、`《…》`
- 模块：`库《…》`、`引入「…」[为《…》]`、`别名:词名`
- 内置原语、比较词（`大于等于` 等）、条件/分号、引文 `[]`、向量 `{}`
- 字符串 `「…」`、前导负号整数、中文数字 0–9、行注释 `#`
