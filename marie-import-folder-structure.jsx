/**
 * Import Folder Structure — After Effects ExtendScript (ES3)
 *
 * 사용법: AE 메뉴 File > Scripts > Run Script File… 에서 이 파일 실행
 * 또는 Scripts 폴더에 두고 File > Scripts 에서 선택
 *
 * 동작: 폴더 선택 대화상자에서 디스크 폴더를 고르면,
 *       프로젝트 패널에 같은 이름의 최상위 폴더를 만들고
 *       그 안에 하위 폴더·파일 구조를 그대로 재현하며 푸티지를 가져옵니다.
 *
 * 참고: 이미지 시퀀스는 폴더 단위 자동 병합이 UI 가져오기만큼 정교하지 않습니다.
 *       시퀀스가 깨지면 해당 폴더에서 첫 프레임만 지정해 시퀀스로 다시 가져오세요.
 *
 * fsName은 디스크 이름 그대로입니다. 경로를 읽을 수 없을 때만 name을 한 번 디코딩합니다.
 */

(function () {
  function getUnicodeEntryName(entry) {
    var path, raw;
    try {
      path = entry.fsName;
    } catch (e0) {
      path = "";
    }
    if (path) {
      path = path.replace(/[\/\\]+$/, "");
      if (path) {
        var last = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
        return path.substring(last + 1);
      }
    }
    try {
      raw = entry.name || "";
    } catch (e1) {
      return "";
    }
    try {
      return decodeURIComponent(raw);
    } catch (e2) {
      return raw;
    }
  }

  function sortedEntries(list) {
    var entries = [];
    var i, j, tmp;
    for (i = 0; i < list.length; i++) {
      entries.push({ entry: list[i], label: getUnicodeEntryName(list[i]) });
    }
    // 같은 이름의 항목도 기존과 같은 순서로 가져오도록 교환 순서를 유지합니다.
    for (i = 0; i < entries.length - 1; i++) {
      for (j = i + 1; j < entries.length; j++) {
        if (entries[i].label > entries[j].label) {
          tmp = entries[i];
          entries[i] = entries[j];
          entries[j] = tmp;
        }
      }
    }
    return entries;
  }

  function shouldSkipName(name) {
    return !name || name.charAt(0) === "." || name === "Thumbs.db";
  }

  function moveImportResultIntoFolder(importResult, destFolder) {
    if (!destFolder) return;
    var i;
    if (importResult instanceof Array) {
      for (i = 0; i < importResult.length; i++) {
        importResult[i].parentFolder = destFolder;
      }
      return;
    }
    importResult.parentFolder = destFolder;
  }

  function importDiskFile(file, destFolder) {
    try {
      if (!file.exists) return "파일을 찾을 수 없습니다.";
      var result = app.project.importFile(new ImportOptions(file));
      if (!result || (result instanceof Array && !result.length)) {
        return "가져온 항목이 없습니다.";
      }
      moveImportResultIntoFolder(result, destFolder);
      return "";
    } catch (e) {
      return String((e && e.message) || e) || "파일을 가져올 수 없습니다.";
    }
  }

  function importDiskTree(diskFolder, projectFolder, stats, prefix) {
    var list = diskFolder.getFiles();
    if (!list) return;

    var entries = sortedEntries(list);
    var i;
    for (i = 0; i < entries.length; i++) {
      var entry = entries[i].entry;
      var label = entries[i].label;
      if (shouldSkipName(label)) continue;

      if (entry instanceof Folder) {
        var subProj = projectFolder.items.addFolder(label);
        importDiskTree(entry, subProj, stats, prefix + label + "/");
      } else if (entry instanceof File) {
        var reason = importDiskFile(entry, projectFolder);
        if (reason) {
          stats.skipped++;
          if (stats.failures.length < 10) {
            stats.failures.push(prefix + label + " — " + reason.replace(/[\r\n]+/g, " "));
          }
        } else {
          stats.imported++;
        }
      }
    }
  }

  var rootDisk = Folder.selectDialog("프로젝트로 가져올 폴더를 선택하세요");
  if (!rootDisk) return;

  app.beginUndoGroup("폴더 구조 가져오기");

  var stats = { imported: 0, skipped: 0, failures: [] };

  try {
    var rootLabel = getUnicodeEntryName(rootDisk);
    var rootProj = app.project.items.addFolder(rootLabel);
    importDiskTree(rootDisk, rootProj, stats, "");

    var message = "가져오기 완료\n\n성공: " + stats.imported + "개 파일\n";
    if (stats.skipped) {
      message += "건너뜀(미지원·오류): " + stats.skipped + "개\n\n" + stats.failures.join("\n");
      var remaining = stats.skipped - stats.failures.length;
      if (remaining) message += "\n외 " + remaining + "건";
      message += "\n\n파일 위치와 형식을 확인한 다음 누락된 파일만 다시 가져오십시오.\n";
    }
    alert(message + "\n프로젝트 폴더: \"" + rootLabel + "\"");
  } catch (err) {
    alert("오류: " + err.toString());
  } finally {
    app.endUndoGroup();
  }
})();
