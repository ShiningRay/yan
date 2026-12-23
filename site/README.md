# Yan 官网静态站

自包含静态站，无构建步骤与第三方依赖，可由任意静态服务器托管。

- `index.html` / `styles.css` / `app.js`：介绍页与 Playground 界面
- `primitives.js`：单字原语的栈效果与帮助文案，供横带悬停提示使用
- `playground-worker.js`：在 Web Worker 中加载 `core.mjs` 并执行用户代码
- `core.mjs`、`examples.js`：由 `node tools/build-site.mjs` 从仓库生成，请勿手改
- `favicon.svg`：站点图标

本地预览：

```bash
python3 -m http.server 8080 --directory site
```

Playground 使用 ES 模块与模块 Worker，需通过 HTTP(S) 访问，不能直接双击 `index.html` 以 file:// 打开。
