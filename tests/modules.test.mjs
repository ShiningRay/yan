import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";

import { ModuleError, canonicalModuleId, linkModules, loadModuleGraph, parseModuleHeader } from "../modules.mjs";
import { Interpreter } from "../yanstack.mjs";


const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLI = join(ROOT, "yanstack.mjs");


function project(files) {
  const root = mkdtempSync(join(tmpdir(), "yanstack-modules-"));
  for (const [path, content] of Object.entries(files)) {
    const full = join(root, ...path.split("/"));
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}


function assertModuleError(fn, pattern) {
  assert.throws(fn, (error) => {
    assert.equal(error.category, "编译错误", String(error));
    assert.match(error.message, pattern);
    return true;
  });
}


describe("MD1 模块加载与依赖图", () => {
  test("路径规范化：相对引用方与相对项目根", () => {
    const root = project({
      "main.yan": "库《主》。\n引入「./lib/a.yan」。\n",
      "lib/a.yan": "库《甲》。\n引入「../lib/b.yan」。\n引入「lib/c.yan」。\n",
      "lib/b.yan": "库《乙》。\n",
      "lib/c.yan": "库《丙》。\n",
    });
    assert.equal(canonicalModuleId(root, join(root, "main.yan"), "./lib/a.yan"), "lib/a.yan");
    assert.equal(canonicalModuleId(root, join(root, "lib/a.yan"), "../lib/b.yan"), "lib/b.yan");
    assert.equal(canonicalModuleId(root, join(root, "lib/a.yan"), "lib/c.yan"), "lib/c.yan");

    const graph = loadModuleGraph(join(root, "main.yan"));
    assert.deepEqual([...graph.modules.keys()].sort(), [
      "lib/a.yan",
      "lib/b.yan",
      "lib/c.yan",
      "main.yan",
    ]);
    assert.deepEqual(graph.order, ["lib/b.yan", "lib/c.yan", "lib/a.yan", "main.yan"]);
  });

  test("路径越界、绝对路径、扩展名与主机分隔符", () => {
    const root = project({ "main.yan": "库《主》。\n" });
    const main = join(root, "main.yan");
    assertModuleError(() => canonicalModuleId(root, main, "../x.yan"), /逃出项目根/);
    assertModuleError(() => canonicalModuleId(root, main, "/tmp/x.yan"), /绝对路径/);
    assertModuleError(() => canonicalModuleId(root, main, "./a"), /必须以 \.yan 结尾/);
    assertModuleError(() => canonicalModuleId(root, main, ".\\a.yan"), /主机分隔符/);
  });

  test("不同路径文本指向同一模块时去重", () => {
    const root = project({
      "main.yan": "库《主》。\n引入「./a.yan」。\n引入「a.yan」。\n引入「lib/../a.yan」。\n",
      "a.yan": "库《甲》。\n",
    });
    const graph = loadModuleGraph(join(root, "main.yan"));
    assert.equal(graph.modules.size, 2);
    assert.deepEqual(graph.order, ["a.yan", "main.yan"]);
  });

  test("循环引用给出完整模块链", () => {
    const root = project({
      "main.yan": "引入「./a.yan」。\n",
      "a.yan": "库《甲》。\n引入「./b.yan」。\n",
      "b.yan": "库《乙》。\n引入「./a.yan」。\n",
    });
    assert.throws(
      () => loadModuleGraph(join(root, "main.yan")),
      (error) => {
        assert.ok(error instanceof ModuleError);
        assert.match(error.message, /循环引用/);
        assert.match(error.message, /a\.yan → b\.yan → a\.yan/);
        return true;
      },
    );
  });

  test("模块不存在时带原始路径与引用方", () => {
    const root = project({ "main.yan": "库《主》。\n引入「./missing.yan」。\n" });
    assert.throws(
      () => loadModuleGraph(join(root, "main.yan")),
      (error) => {
        assert.ok(error instanceof ModuleError);
        assert.match(error.message, /模块不存在：missing\.yan/);
        assert.equal(error.details.rawPath, "./missing.yan");
        assert.equal(error.details.importer, "main.yan");
        return true;
      },
    );
  });

  test("初始化顺序：依赖先于引用方，同级按引入顺序", () => {
    const root = project({
      "main.yan": "库《主》。\n引入「./b.yan」。\n引入「./a.yan」。\n",
      "a.yan": "库《甲》。\n引入「./d.yan」。\n",
      "b.yan": "库《乙》。\n",
      "d.yan": "库《丁》。\n",
    });
    const graph = loadModuleGraph(join(root, "main.yan"));
    assert.deepEqual(graph.order, ["b.yan", "d.yan", "a.yan", "main.yan"]);
  });

  test("入口可省略库声明，库文件不可", () => {
    const entryRoot = project({ "main.yan": "一 二加。\n" });
    const entry = loadModuleGraph(join(entryRoot, "main.yan"));
    assert.equal(entry.modules.get("main.yan").name, "<entry>");

    const libraryRoot = project({
      "main.yan": "引入「./a.yan」。\n",
      "a.yan": "一。\n",
    });
    assertModuleError(() => loadModuleGraph(join(libraryRoot, "main.yan")), /库文件首条语句必须是/);
  });

  test("重复别名与同名别名均报错", () => {
    const duplicate = project({
      "main.yan": "库《主》。\n引入「./a.yan」为《甲》。\n引入「./b.yan」为《甲》。\n",
      "a.yan": "库《A》。\n",
      "b.yan": "库《B》。\n",
    });
    assertModuleError(() => loadModuleGraph(join(duplicate, "main.yan")), /重复库别名《甲》/);

    const selfNamed = project({
      "main.yan": "库《主》。\n引入「./a.yan」为《主》。\n",
      "a.yan": "库《A》。\n",
    });
    assertModuleError(() => loadModuleGraph(join(selfNamed, "main.yan")), /不得与当前库同名/);
  });

  test("头部语法错误带源位置", () => {
    const root = project({
      "main.yan": "库《主》。\n引入「./a.yan」。\n",
      "a.yan": "库《甲》\n",
    });
    assertModuleError(() => loadModuleGraph(join(root, "main.yan")), /a\.yan:1:\d+: 模块头部语句必须以「。」结束/);
  });

  test("头部解析在模块体前停止", () => {
    const source = "库《主》。\n引入「./a.yan」为《甲》。\n{1 2}快排！\n";
    const header = parseModuleHeader(source, "main.yan");
    assert.equal(header.name, "主");
    assert.deepEqual(header.imports, [
      { rawPath: "./a.yan", alias: "甲", line: 2, column: 3 },
    ]);
    assert.ok(header.restIndex > 0);
  });
});


function runProject(files, entry = "main.yan") {
  const root = project(files);
  const graph = loadModuleGraph(join(root, entry));
  const linked = linkModules(graph);
  let output = "";
  const interpreter = new Interpreter({
    write: (chunk) => {
      output += chunk;
    },
  });
  interpreter.runProgram(linked);
  return output;
}


describe("MD3 本地词典、导出表与跨库链接", () => {
  test("跨库调用、依赖初始化与私有词内部可用", () => {
    assert.equal(
      runProject({
        "main.yan":
          "库《主》。\n引入「./lib/sort.yan」为《排序》。\n{3 1 2}排序:快排！\n五 三 排序:最小！\n",
        "lib/sort.yan":
          "库《排序》。\n引入「./vec.yan」为《向量》。\n公词《快排》——复长1大于？复首换尾复[二挑小于]滤换[二挑大于等于]滤换快排换快排轮单轮换接换接；；毕。\n公词《最小》——向量:较小毕。\n词《内部》——零毕。\n",
        "lib/vec.yan": "库《向量》。\n公词《较小》——复二挑换小于？弃；换弃；毕。\n",
      }),
      "{1 2 3}\n3\n",
    );
  });

  test("跨库访问私有词被拒绝", () => {
    assertModuleError(
      () =>
        runProject({
          "main.yan": "库《主》。\n引入「./a.yan」为《甲》。\n甲:内部。\n",
          "a.yan": "库《甲》。\n词《内部》——零毕。\n",
        }),
      /私有词《内部》/,
    );
  });

  test("未知导出列出可用导出，未知别名单独报错", () => {
    const files = {
      "main.yan": "库《主》。\n引入「./a.yan」为《甲》。\n甲:不存在。\n",
      "a.yan": "库《甲》。\n公词《公开》——零毕。\n",
    };
    assertModuleError(() => runProject(files), /没有公开词《不存在》.*可用导出：公开/);
    assertModuleError(
      () =>
        runProject({
          "main.yan": "库《主》。\n未知:甲。\n",
        }),
      /未知库别名《未知》/,
    );
  });

  test("被引库的词不进入当前库裸词池", () => {
    assert.equal(
      runProject({
        "main.yan":
          "库《主》。\n引入「./b.yan」为《乙库》。\n词《甲》——一毕。\n词《乙》——二毕。\n甲乙加！\n",
        "b.yan": "库《乙库》。\n公词《甲乙》——99毕。\n",
      }),
      "3\n",
    );
  });

  test("当前库可用库名限定调用自身公开词", () => {
    assert.equal(
      runProject({
        "main.yan": "库《主》。\n引入「./a.yan」为《甲》。\n五 甲:叠增！\n",
        "a.yan":
          "库《甲》。\n公词《增》——一加毕。\n公词《叠增》——甲:增 增毕。\n",
      }),
      "7\n",
    );
  });

  test("重复库名与库文件顶层语句均报错", () => {
    assertModuleError(
      () =>
        runProject({
          "main.yan": "库《主》。\n引入「./a.yan」为《甲》。\n引入「./b.yan」为《乙》。\n",
          "a.yan": "库《同名》。\n",
          "b.yan": "库《同名》。\n",
        }),
      /重复库名《同名》/,
    );
    assertModuleError(
      () =>
        runProject({
          "main.yan": "库《主》。\n引入「./a.yan」为《甲》。\n",
          "a.yan": "库《甲》。\n一！\n",
        }),
      /库文件只允许库\/引入\/词\/公词语句/,
    );
  });
});

describe("MD4 确定性初始化与 CLI 链接", () => {
  test("CLI 直接运行拆库快速排序 demo", () => {
    const result = spawnSync(process.execPath, [CLI, "examples/modules/main.yan"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "{1 3 3 5 9}\n");
    assert.equal(result.stderr, "");
  });

  test("链接结果确定且重复执行一致", () => {
    const files = {
      "main.yan": "库《主》。\n引入「./a.yan」为《甲》。\n{3 1 2}甲:快排！\n",
      "a.yan":
        "库《甲》。\n公词《快排》——复长1大于？复首换尾复[二挑小于]滤换[二挑大于等于]滤换快排换快排轮单轮换接换接；；毕。\n",
    };
    const root = project(files);
    const first = linkModules(loadModuleGraph(join(root, "main.yan")));
    const second = linkModules(loadModuleGraph(join(root, "main.yan")));
    assert.deepEqual(first, second);

    const run = () => {
      let output = "";
      const interpreter = new Interpreter({
        write: (chunk) => {
          output += chunk;
        },
      });
      interpreter.runProgram(linkModules(loadModuleGraph(join(root, "main.yan"))));
      return output;
    };
    assert.equal(run(), run());
    assert.equal(run(), "{1 2 3}\n");
  });

  test("CLI 模块错误写 stderr 并以 1 退出", () => {
    const root = project({
      "main.yan": "库《主》。\n引入「./a.yan」为《甲》。\n甲:内部。\n",
      "a.yan": "库《甲》。\n词《内部》——零毕。\n",
    });
    const result = spawnSync(process.execPath, [CLI, join(root, "main.yan")], {
      cwd: ROOT,
      encoding: "utf8",
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /编译错误：.*私有词《内部》/);
    assert.equal(result.stdout, "");
  });
});
