function normalizeConversationText(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function collapseRepeatedLetters(value) {
  const normalized = String(value || "").replace(/(.)\1{2,}/g, "$1$1");
  return normalized.replace(/^(he[^ ]+)\b/, function (word) {
    return word === "hello" ? word : word.replace(/(.)\1+/g, "$1");
  });
}

function isGreeting(value) {
  const normalized = normalizeConversationText(value);
  const collapsed = collapseRepeatedLetters(normalized);
  if (collapsed === "gm") return true;
  const words = collapsed.split(" ");
  const greeting = words[0] || "";
  const tail = words.slice(1).join(" ");
  const allowedTail = ["", "there", "how are you", "how are you doing", "how are you today", "how are you doing today"];
  if (editDistanceAtMostOne(greeting, "good") && words.length === 2 &&
      ["morning", "afternoon", "evening"].some(function (target) {
        return editDistanceAtMostOne(words[1], target) || (words[1].length >= 2 && target.indexOf(words[1]) === 0);
      })) return true;
  if (allowedTail.indexOf(tail) < 0) return false;
  if (/^(?:h|he|hel|hell)$/.test(greeting) && !tail) return true;
  if (["hi", "hello", "hey"].some(function (target) { return editDistanceAtMostOne(greeting, target); })) return true;
  if (editDistanceAtMostOne(greeting, "good")) {
    return ["morning", "afternoon", "evening"].some(function (target) {
      return editDistanceAtMostOne(words[1] || "", target);
    });
  }
  return ["goodmorning", "goodafternoon", "goodevening"].some(function (target) {
    return editDistanceAtMostOne(collapsed.replace(/ /g, ""), target);
  });
}

function editDistanceAtMostOne(left, right) {
  if (left === right) return true;
  if (Math.abs(left.length - right.length) > 1) return false;
  let leftIndex = 0;
  let rightIndex = 0;
  let differences = 0;
  while (leftIndex < left.length && rightIndex < right.length) {
    if (left[leftIndex] === right[rightIndex]) {
      leftIndex += 1;
      rightIndex += 1;
      continue;
    }
    differences += 1;
    if (differences > 1) return false;
    if (left.length > right.length) leftIndex += 1;
    else if (right.length > left.length) rightIndex += 1;
    else { leftIndex += 1; rightIndex += 1; }
  }
  if (leftIndex < left.length || rightIndex < right.length) differences += 1;
  return differences <= 1;
}

function greetingReply(value) {
  const normalized = collapseRepeatedLetters(normalizeConversationText(value));
  if (/^(?:gm|good ?mo)/.test(normalized)) return "Good morning! How can I help you today?";
  if (/^good ?af/.test(normalized)) return "Good afternoon! How can I help you today?";
  if (/^good ?ev/.test(normalized)) return "Good evening! How can I help you today?";
  if (/^(?:hey|he|h)$/.test(normalized)) return "Hey! How can I help you today?";
  if (/^(?:hello|helo|heelo|hel|hell)/.test(normalized) || editDistanceAtMostOne(normalized, "hello")) return "Hello! What can I help you with?";
  return "Hi! How can I help you today?";
}

function classifySimpleIntent(value) {
  const normalized = normalizeConversationText(value);
  if (isGreeting(normalized)) return { category: "GREETING", reply: greetingReply(normalized) };

  const conversational = /^(?:how are you(?: doing)?(?: today)?|thanks?(?: a lot)?|thank you(?: very much)?|okay|ok|alright|all right|got it|understood|sure|no problem|you are welcome|you re welcome|goodbye|bye|see you|take care|have a (?:good|great|nice) day|i appreciate it|that helps|thats helpful|sounds good|that is interesting|thats interesting|interesting|great|nice|cool|makes sense|all good|what can you do|what can you help me with)$/.test(normalized);
  if (!conversational) return null;

  if (/^how are you/.test(normalized)) return { category: "GENERAL_CONVERSATION", reply: "I’m doing well, thanks for asking! How can I help you with Sakamoto POS?" };
  if (/^thanks|^thank you|^i appreciate it/.test(normalized)) return { category: "GENERAL_CONVERSATION", reply: "You’re welcome! Let me know if you have another question about Sakamoto POS." };
  if (/^(?:goodbye|bye|see you|take care|have a (?:good|great|nice) day)$/.test(normalized)) return { category: "GENERAL_CONVERSATION", reply: "Goodbye! Feel free to ask if you need help with Sakamoto POS later." };
  if (/^(?:you are welcome|you re welcome)$/.test(normalized)) return { category: "GENERAL_CONVERSATION", reply: "Glad I could help!" };
  if (/^(?:that helps|thats helpful|sounds good|that is interesting|thats interesting|interesting|great|nice|cool|makes sense|all good)$/.test(normalized)) return { category: "GENERAL_CONVERSATION", reply: "Glad to hear it! Let me know if you have another POS question." };
  if (/^(?:got it|understood)$/.test(normalized)) return { category: "GENERAL_CONVERSATION", reply: "Got it!" };
  if (/^(?:sure|no problem)$/.test(normalized)) return { category: "GENERAL_CONVERSATION", reply: "Sure!" };
  if (/^(?:what can you do|what can you help me with)$/.test(normalized)) return { category: "GENERAL_CONVERSATION", reply: "I’m Sakamoto AI, designed to help with Sakamoto POS features, pages, and documented workflows." };
  return { category: "GENERAL_CONVERSATION", reply: "Okay!" };
}

module.exports = { classifySimpleIntent, greetingReply, isGreeting, normalizeConversationText };
