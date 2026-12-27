"use strict";

function getActivePrefix(content, prefix) {
  const message = String(content || "");
  return prefix && message.startsWith(prefix) ? prefix : null;
}

function isAutomodCommand(content, prefix) {
  const activePrefix = getActivePrefix(String(content || "").trimStart(), prefix);
  if (!activePrefix) return false;
  return /^(automod|am|automoderation|antiping|ap)(?:\s|$)/i.test(
    String(content || "").trimStart().slice(activePrefix.length).trimStart(),
  );
}

module.exports = { getActivePrefix, isAutomodCommand };
