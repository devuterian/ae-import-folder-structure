// node --test tests/import.test.js
var test = require("node:test");
var assert = require("node:assert/strict");
var source = require("node:fs").readFileSync(__dirname + "/../marie-import-folder-structure.jsx", "utf8");
var run = new Function("Folder", "File", "ImportOptions", "app", "alert", source);

function Folder(name, children) {
  this.fsName = "/disk/" + name + "/";
  this.children = children;
}
Folder.prototype.getFiles = function () { return this.children; };

function File(name, error) {
  this.fsName = "/disk/" + name;
  this.exists = true;
  this.error = error;
}

function simulate(root) {
  var log = { folders: [], files: [], undo: [], alerts: [] };
  Folder.selectDialog = function () { return root; };
  function items(path) {
    return { addFolder: function (label) {
      var full = path + label;
      log.folders.push(full);
      return { path: full, items: items(full + "/") };
    } };
  }
  function ImportOptions(file) { this.file = file; }
  var app = {
    beginUndoGroup: function (label) { log.undo.push(label); },
    endUndoGroup: function () { log.undo.push("end"); },
    project: {
      items: items(""),
      importFile: function (io) {
        if (io.file.error) throw new Error(io.file.error);
        log.files.push(io.file);
        return "result" in io.file ? io.file.result : io.file;
      }
    }
  };
  run(Folder, File, ImportOptions, app, function (msg) { log.alerts.push(msg); });
  return log;
}

test("한글 경로와 하위 구조, 숨김 파일 제외, 실행 취소 한 단계", function () {
  var clip = new File("음악.wav");
  var log = simulate(new Folder("작업", [
    new Folder("소스", [clip, new File(".DS_Store"), new File("Thumbs.db")]),
    new Folder(".숨김", [new File("a.mov")])
  ]));
  assert.deepEqual(log.folders, ["작업", "작업/소스"]);
  assert.deepEqual(log.files, [clip]);
  assert.equal(clip.parentFolder.path, "작업/소스");
  assert.deepEqual(log.undo, ["폴더 구조 가져오기", "end"]);
  assert.equal(log.alerts.length, 1);
  assert.doesNotMatch(log.alerts[0], /건너뜀|실패/);
});

test("fsName의 %20은 공백으로 바뀌지 않음", function () {
  assert.deepEqual(simulate(new Folder("컷%20A", [])).folders, ["컷%20A"]);
});

test("fsName의 %2Eshot은 숨김 파일이 아님", function () {
  var clip = new File("%2Eshot.mov");
  assert.deepEqual(simulate(new Folder("루트", [clip])).files, [clip]);
});

test("fsName이 없으면 name만 한 번 디코딩하고 깨진 인코딩은 유지", function () {
  var encoded = new Folder("", []);
  encoded.fsName = "";
  encoded.name = encodeURIComponent("한 글%20");
  var bad = new Folder("", []);
  bad.fsName = "";
  bad.name = "%zz";
  assert.deepEqual(simulate(new Folder("루트", [encoded, bad])).folders,
    ["루트", "루트/%zz", "루트/한 글%20"]);
});

test("같은 이름의 항목도 기존 교환 순서 유지", function () {
  var b1 = new File("b"), b2 = new File("b"), a = new File("a");
  var files = simulate(new Folder("root", [b1, b2, a])).files;
  assert.equal(files[0], a);
  assert.equal(files[1], b2);
  assert.equal(files[2], b1);
});

test("항목마다 fsName 한 번만 읽기", function () {
  var reads = 0, files = [];
  for (var i = 0; i < 600; i++) {
    files.push(Object.defineProperty(new File("a"), "fsName", {
      get: function () { reads++; return "/disk/a"; }
    }));
  }
  assert.equal(simulate(new Folder("root", files)).files.length, 600);
  assert.equal(reads, 600);
});

test("실패 12건 중 경로와 원인 10건만 표시하고 가져오기 계속", function () {
  var missing = new File("00%20.mov");
  missing.exists = false;
  var clips = [missing];
  for (var i = 1; i < 12; i++) clips.push(new File((i < 10 ? "0" : "") + i + ".mov", "지원하지 않는 형식"));
  clips.push(new File("ok.mov"));
  var log = simulate(new Folder("작업", [new Folder("소스", clips)]));
  assert.deepEqual(log.undo, ["폴더 구조 가져오기", "end"]);
  assert.equal(log.alerts.length, 1);
  var msg = log.alerts[0];
  assert.match(msg, /성공: 1개/);
  assert.match(msg, /12개/);
  assert.match(msg, /소스\/00%20\.mov.*찾을 수 없습니다/);
  assert.match(msg, /소스\/09\.mov.*지원하지 않는 형식/);
  assert.equal(msg.match(/\.mov/g).length, 10);
  assert.doesNotMatch(msg, /1[01]\.mov/);
  assert.match(msg, /외 2건/);
});

test("여러 결과를 한 폴더에 배치하고 빈 결과는 실패로 집계", function () {
  var group = new File("group.psd"), empty = new File("empty.mov"), missing = new File("missing.mov");
  group.result = [{}, {}];
  empty.result = [];
  missing.result = null;
  var log = simulate(new Folder("루트", [group, empty, missing]));
  assert.equal(group.result[0].parentFolder.path, "루트");
  assert.equal(group.result[1].parentFolder, group.result[0].parentFolder);
  assert.match(log.alerts[0], /성공: 1개/);
  assert.match(log.alerts[0], /empty\.mov.*가져온 항목이 없습니다/);
  assert.match(log.alerts[0], /missing\.mov.*가져온 항목이 없습니다/);
  assert.doesNotMatch(log.alerts[0], /외 \d+건/);
});

test("폴더 선택 취소 시 실행 취소 기록 없음, 예외 시 그룹 닫기", function () {
  assert.deepEqual(simulate(null).undo, []);
  var root = new Folder("루트", []);
  root.getFiles = function () { throw new Error("읽기 실패"); };
  var log = simulate(root);
  assert.deepEqual(log.undo, ["폴더 구조 가져오기", "end"]);
  assert.match(log.alerts[0], /읽기 실패/);
});
