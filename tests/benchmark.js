// node tests/benchmark.js — compare just the sorting code in the two JSX versions.
var assert = require("node:assert/strict");
var script = "marie-import-folder-structure.jsx";
var oldSource = require("node:child_process").execFileSync("git", ["show", "da5816b:" + script], {
  cwd: __dirname, encoding: "utf8"
});
var source = require("node:fs").readFileSync(__dirname + "/../" + script, "utf8");

function sorter(code, body) {
  var helpers = code.slice(code.indexOf("function getUnicodeEntryName"), code.indexOf("function shouldSkipName"));
  return new Function("list", helpers + "\n" + body);
}
var before = sorter(oldSource, "var copy = list.slice(); bubbleSortFiles(copy); return copy;");
var after = sorter(source, "return sortedEntries(list);");

function sample(sort, list, times) {
  var start = performance.now();
  var result = sort(list);
  times.push(performance.now() - start);
  return result;
}

function median(times) {
  return times.sort(function (a, b) { return a - b; })[7];
}

function benchmark(title, name) {
  var list = [], oldTimes = [], newTimes = [];
  for (var i = 0; i < 600; i++) {
    list.push({ fsName: "/disk/" + name((i * 347) % 600) + ".mov" });
  }
  for (i = 0; i < 5; i++) {
    before(list);
    after(list);
  }
  for (i = 0; i < 15; i++) {
    var original = sample(before, list, oldTimes);
    var sorted = sample(after, list, newTimes);
    assert.equal(sorted.length, original.length);
    for (var j = 0; j < original.length; j++) assert.equal(sorted[j].entry, original[j]);
  }
  var a = median(oldTimes), b = median(newTimes);
  console.log(title, a.toFixed(3), "ms ->", b.toFixed(3), "ms", (a / b).toFixed(2) + "x", "600/600");
}

benchmark("고유", function (n) { return "shot" + n; });
benchmark("동일", function () { return "same"; });
benchmark("중복 혼합", function (n) { return "shot" + (n % 13); });
benchmark("한글 혼합", function (n) { return (n % 2 ? "촬영 컷" : "shot") + n; });
