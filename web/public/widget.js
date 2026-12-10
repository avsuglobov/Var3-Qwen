/*!
 * Встраиваемый чат-виджет AI Workspace (Волна 2, Шаг 5). Лёгкий embed-скрипт без зависимостей:
 * <script src="https://<хост>/widget.js" data-token="wgt-…" data-accent="#B8431A"
 *         data-position="bottom-right" defer></script>
 * Токен и настройки — из «Интеграций» воркспейса; чат открывается в iframe /widget/<token>
 * (изоляция стилей сайта), сообщения идут в публичный API воркспейса с rate-limit.
 */
(function () {
  "use strict";
  var script = document.currentScript;
  if (!script) return;
  var token = script.getAttribute("data-token") || "";
  if (!token) return;
  var accent = script.getAttribute("data-accent") || "";
  var position = script.getAttribute("data-position") === "bottom-left" ? "left" : "right";
  var base;
  try {
    base = new URL(script.src).origin;
  } catch {
    base = location.origin;
  }

  var SIDES = {
    left: { left: "16px", right: "auto" },
    right: { left: "auto", right: "16px" }
  };
  var side = SIDES[position] || SIDES.right;

  var frame = document.createElement("iframe");
  frame.src = base + "/widget/" + encodeURIComponent(token);
  frame.title = "Чат поддержки";
  frame.setAttribute("allow", "clipboard-write");
  frame.style.cssText =
    "position:fixed;bottom:88px;" + sideCss() +
    "width:min(380px,calc(100vw - 32px));height:min(560px,72vh);" +
    "border:0;border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.25);z-index:2147483000;display:none;background:#fff;";
  frame.loading = "lazy";

  function sideCss() {
    return "left:" + side.left + ";right:" + side.right + ";";
  }

  var launcher = document.createElement("button");
  launcher.type = "button";
  launcher.setAttribute("aria-expanded", "false");
  launcher.setAttribute("aria-label", "Открыть чат поддержки");
  launcher.style.cssText =
    "position:fixed;bottom:16px;" + sideCss() +
    "width:56px;height:56px;border-radius:999px;border:0;cursor:pointer;z-index:2147483001;" +
    "font:600 13px/1 system-ui,-apple-system,sans-serif;color:" + (accent ? textOn(accent) : "#fff") + ";" +
    (accent ? "background:" + accent + ";" : "") +
    "box-shadow:0 8px 24px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;";
  launcher.textContent = "Чат";

  // Текст на акценте выбирается по яркости (контраст читаемости): тёмный акцент — белый текст.
  function textOn(hex) {
    var m = /^#([0-9a-fA-F]{6})$/.exec(hex);
    if (!m) return "#fff";
    var v = parseInt(m[1], 16);
    var lum = (0.2126 * ((v >> 16) & 255) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255)) / 255;
    return lum > 0.6 ? "#171513" : "#fff";
  }

  function setOpen(next) {
    open = next;
    frame.style.display = open ? "block" : "none";
    launcher.setAttribute("aria-expanded", open ? "true" : "false");
    launcher.setAttribute("aria-label", open ? "Закрыть чат поддержки" : "Открыть чат поддержки");
    launcher.textContent = open ? "×" : "Чат";
    launcher.style.fontSize = open ? "24px" : "13px";
  }

  launcher.addEventListener("click", function () {
    setOpen(!open);
  });

  var mount = function () {
    document.body.appendChild(frame);
    document.body.appendChild(launcher);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
