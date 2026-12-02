(function () {
  const WIDGET_ID = "sakamoto-floating-ai-chatbot";
  const PROFILE_SRC = "/assets/images/cropped_circle_image.png";
  const icons = {
    assistant: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.4 4.2L18 8.6l-4.6 1.4L12 15l-1.4-5L6 8.6l4.6-1.4L12 3z"></path></svg>',
    chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6.5A3.5 3.5 0 0 1 8.5 3h7A3.5 3.5 0 0 1 19 6.5v5A3.5 3.5 0 0 1 15.5 15H11l-4.5 4v-4A3.5 3.5 0 0 1 3 11.5v-5Z"></path><path d="M8 8h8"></path><path d="M8 11h5"></path></svg>',
    menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16"></path><path d="M4 12h16"></path><path d="M4 18h16"></path></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14"></path><path d="M5 12h14"></path></svg>',
    minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"></path></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12"></path><path d="M18 6L6 18"></path></svg>',
    send: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 2 11 13"></path><path d="M22 2 15 22l-4-9-9-4 20-7z"></path></svg>'
  };
  const state = { messages: [], pendingRequests: 0, sessionId: 0, conversations: [], activeConversationId: "", storageKey: null };

  function init(options) {
    const settings = Object.assign({ role: "", prefix: "" }, options || {});
    if (!isEligible(settings)) {
      destroy();
      return;
    }

    let widget = document.getElementById(WIDGET_ID);
    if (!widget) {
      widget = buildWidget(settings);
      document.body.appendChild(widget);
      bindWidget(widget);
    }
    widget.dataset.role = settings.role;
    widget.hidden = false;
    hydrateHistory(widget);
  }

  function isEligible(settings) {
    const role = String(settings.role || "").toLowerCase();
    const prefix = String(settings.prefix || role || "").trim();
    const pathname = String(window.location.pathname || "").replace(/\\/g, "/");
    const isSalesSummaryPage = /\/views\/(?:owner|manager)\/reports\/sales-summary\.html$/i.test(pathname);
    const isOwnerPage = /^owner$/i.test(role) && /^\/views\/owner\//i.test(pathname);
    const isManagerPage = /^manager$/i.test(role) && /^\/views\/manager\//i.test(pathname);
    if (!((isSalesSummaryPage && /^(owner|manager)$/.test(role)) || isOwnerPage || isManagerPage) || !prefix) return false;
    return Boolean(
      document.querySelector("." + prefix + "-user-card") &&
      document.querySelector("." + prefix + "-notification-shell")
    );
  }

  function buildWidget(settings) {
    const widget = document.createElement("section");
    const isSalesSummary = /\/reports\/sales-summary\.html$/i.test(String(window.location.pathname || ""));
    const isOwner = String(settings && settings.role || "").toLowerCase() === "owner";
    const roleLabel = isOwner ? "Owner" : "Manager";
    const assistantTitle = "Sakamoto AI";
    const assistantSubtitle = "Sakamoto POS assistant";
    const assistantLabel = "Sakamoto POS questions";
    widget.id = WIDGET_ID;
    widget.className = "sakamoto-floating-ai-chatbot";
    widget.setAttribute("aria-label", assistantTitle);
    widget.innerHTML = '' +
      '<button class="ai-chatbot-fab" type="button" aria-label="Open ' + assistantTitle + '" aria-expanded="false" aria-controls="ai-chatbot-panel" data-chatbot-toggle>' +
        icons.chat +
      '</button>' +
      '<section class="ai-chatbot-panel" id="ai-chatbot-panel" role="dialog" aria-label="' + assistantTitle + '" aria-modal="false" hidden>' +
        '<header class="ai-chatbot-header">' +
          '<div class="ai-chatbot-brand">' +
            '<span class="ai-chatbot-brand-icon">' + icons.assistant + '</span>' +
            '<div class="ai-chatbot-brand-copy"><strong>' + assistantTitle + '</strong><span>' + assistantSubtitle + '</span></div>' +
          '</div>' +
          '<img class="ai-chatbot-header-profile" src="' + PROFILE_SRC + '" alt="" aria-hidden="true">' +
          '<div class="ai-chatbot-header-actions">' +
            '<button class="ai-chatbot-icon-button ai-chatbot-history-toggle" type="button" aria-label="Chat history" title="Chat history" aria-expanded="false" data-ai-chatbot-history-toggle>' + icons.menu + '</button>' +
            '<button class="ai-chatbot-icon-button" type="button" aria-label="New chat" title="New chat" data-chatbot-new>' + icons.plus + '</button>' +
            '<button class="ai-chatbot-icon-button" type="button" aria-label="Minimize" title="Minimize" data-chatbot-minimize>' + icons.minus + '</button>' +
            '<button class="ai-chatbot-icon-button" type="button" aria-label="Close" title="Close" data-chatbot-close>' + icons.close + '</button>' +
          '</div>' +
        '</header>' +
        '<div class="ai-chatbot-body">' +
          '<aside class="ai-chatbot-history" aria-label="Chat history" data-ai-chatbot-history>' +
            '<div class="ai-chatbot-history-header"><strong>Recent chats</strong></div>' +
            '<div class="ai-chatbot-history-list" data-ai-chatbot-history-list></div>' +
          '</aside>' +
          '<section class="ai-chatbot-main" aria-label="' + assistantLabel + '">' +
            '<div class="ai-chatbot-messages" role="log" aria-live="polite" aria-relevant="additions" data-chatbot-messages>' +
              '<div class="ai-chatbot-empty"><span class="ai-chatbot-empty-icon">' + icons.assistant + '</span><strong>' + (isSalesSummary ? "Ask about Sales Summary" : "Ask about " + roleLabel + " workflows") + '</strong><span>' + (isSalesSummary ? "I can explain the page, its filters, metrics, charts, table, exports, and related reports." : "I can explain verified " + roleLabel + " pages, features, settings, and workflows.") + '</span></div>' +
            '</div>' +
            '<form class="ai-chatbot-form" data-chatbot-form>' +
              '<label class="ai-chatbot-input-label">' +
                '<span>Message</span>' +
                '<textarea rows="1" maxlength="2000" placeholder="' + (isSalesSummary ? "Ask about this report..." : "Ask about a " + roleLabel + " page...") + '" aria-label="' + assistantTitle + '" data-chatbot-input></textarea>' +
              '</label>' +
              '<button class="ai-chatbot-send" type="submit" aria-label="Send message" title="Send message" data-chatbot-send>' + icons.send + '</button>' +
            '</form>' +
            '<div class="ai-chatbot-disclaimer">Sakamoto AI can make mistakes. Please verify important information.</div>' +
          '</section>' +
        '</div>' +
      '</section>';
    return widget;
  }

  function bindWidget(widget) {
    const panel = widget.querySelector(".ai-chatbot-panel");
    const toggle = widget.querySelector("[data-chatbot-toggle]");
    const input = widget.querySelector("[data-chatbot-input]");
    const form = widget.querySelector("[data-chatbot-form]");
    const historyToggle = widget.querySelector("[data-ai-chatbot-history-toggle]");
    widget.classList.add("is-history-collapsed");
    const setOpen = function (open) {
      panel.hidden = !open;
      widget.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      if (open) input.focus();
    };

    toggle.addEventListener("click", function () { setOpen(panel.hidden); });
    widget.querySelector("[data-chatbot-minimize]").addEventListener("click", function () { setOpen(false); });
    widget.querySelector("[data-chatbot-close]").addEventListener("click", function () { setOpen(false); });
    widget.querySelector("[data-chatbot-new]").addEventListener("click", function () {
      beginNewChat(widget, input);
    });
    historyToggle.addEventListener("click", function () {
      const open = widget.classList.contains("is-history-collapsed");
      widget.classList.toggle("is-history-collapsed", !open);
      historyToggle.classList.toggle("is-active", open);
      historyToggle.setAttribute("aria-expanded", String(open));
      if (open) renderHistory(widget);
    });
    widget.querySelector("[data-ai-chatbot-history-list]").addEventListener("click", function (event) {
      const button = event.target.closest("[data-ai-conversation-open]");
      if (!button) return;
      openConversation(widget, input, button.getAttribute("data-ai-conversation-open"));
    });
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      sendQuestion(widget, input.value);
    });
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        form.requestSubmit();
      }
    });
    widget.addEventListener("keydown", function (event) {
      if (event.key === "Escape") setOpen(false);
    });
  }

  function historyStorageKey(role) {
    let user = {};
    try {
      if (window.SakamotoStoreAccess && typeof window.SakamotoStoreAccess.currentUser === "function") {
        user = window.SakamotoStoreAccess.currentUser() || {};
      } else {
        user = JSON.parse(window.localStorage.getItem("sakamotoUser") || window.sessionStorage.getItem("sakamotoUser") || "{}");
      }
    } catch (error) {
      user = {};
    }
    const userIdentity = String(user.id || user.userId || user.user_id || user.username || user.email || "").trim().toLowerCase();
    if (!userIdentity) return "";
    const assignedBranches = Array.isArray(user.storeIds) ? user.storeIds : Array.isArray(user.store_ids) ? user.store_ids : Array.isArray(user.branchIds) ? user.branchIds : [];
    const branchScope = assignedBranches.map(String).sort().join(",");
    const permissionScope = user.managerPagePermissions || user.managerPermissions || user.pagePermissions || user.permissions || {};
    const identity = [userIdentity, branchScope, String(Boolean(user.availableAllStores || user.available_all_stores || user.allBranchAccess)), JSON.stringify(permissionScope)].join("|");
    let hash = 2166136261;
    for (let index = 0; index < identity.length; index += 1) {
      hash ^= identity.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return "sakamoto-ai-chat-history:" + String(role || "").toLowerCase() + ":" + (hash >>> 0).toString(36);
  }

  function hydrateHistory(widget) {
    const key = historyStorageKey(widget.dataset.role);
    if (key === state.storageKey) return;
    state.sessionId += 1;
    state.pendingRequests = 0;
    state.storageKey = key;
    state.messages = [];
    state.conversations = [];
    state.activeConversationId = "";
    if (key) {
      try {
        const saved = JSON.parse(window.localStorage.getItem(key) || "[]");
        if (Array.isArray(saved)) {
          state.conversations = saved.map(function (conversation) {
            const messages = Array.isArray(conversation && conversation.messages)
              ? conversation.messages.filter(function (message) {
                return message && (message.role === "user" || message.role === "assistant") &&
                  typeof message.content === "string" && message.content.trim() && !message.pending;
              }).slice(-80).map(function (message) {
                return {
                  role: message.role,
                  content: message.content.slice(0, 4000),
                  sources: message.role === "assistant" ? normalizeMessageSources(message.sources) : []
                };
              })
              : [];
            if (!conversation || !conversation.id || !messages.some(function (message) { return message.role === "user"; })) return null;
            return {
              id: String(conversation.id),
              title: String(conversation.title || firstUserMessage(messages)).slice(0, 80),
              updatedAt: Number(conversation.updatedAt) || 0,
              messages
            };
          }).filter(Boolean).sort(function (left, right) { return right.updatedAt - left.updatedAt; }).slice(0, 30);
        }
      } catch (error) {
        state.conversations = [];
      }
    }
    if (state.conversations.length) {
      const latest = state.conversations[0];
      state.activeConversationId = latest.id;
      state.messages = latest.messages.map(copyMessage);
    }
    renderMessages(widget);
    renderHistory(widget);
  }

  function copyMessage(message) {
    return { role: message.role, content: message.content, sources: normalizeMessageSources(message.sources) };
  }

  function firstUserMessage(messages) {
    const first = (messages || []).find(function (message) { return message.role === "user"; });
    return first ? first.content : "New chat";
  }

  function ensureActiveConversation() {
    if (!state.activeConversationId) {
      state.activeConversationId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    }
  }

  function completedConversationMessages(messages) {
    const completed = [];
    for (let index = 0; index < messages.length; index += 1) {
      const userMessage = messages[index];
      if (!userMessage || userMessage.role !== "user") continue;
      let answerIndex = index + 1;
      while (answerIndex < messages.length && messages[answerIndex].role !== "assistant" && messages[answerIndex].role !== "user") answerIndex += 1;
      const answer = messages[answerIndex];
      if (!answer || answer.role !== "assistant" || answer.pending) continue;
      completed.push(copyMessage(userMessage), copyMessage(answer));
      index = answerIndex;
    }
    return completed.slice(-80);
  }

  function persistActiveConversation(widget) {
    const messages = completedConversationMessages(state.messages);
    if (!state.storageKey || !state.activeConversationId || !messages.some(function (message) { return message.role === "user"; })) return;
    const existingIndex = state.conversations.findIndex(function (conversation) { return conversation.id === state.activeConversationId; });
    const conversation = {
      id: state.activeConversationId,
      title: firstUserMessage(messages).slice(0, 80),
      updatedAt: Date.now(),
      messages
    };
    if (existingIndex >= 0) state.conversations.splice(existingIndex, 1);
    state.conversations.unshift(conversation);
    state.conversations = state.conversations.slice(0, 30);
    try {
      window.localStorage.setItem(state.storageKey, JSON.stringify(state.conversations));
    } catch (error) {}
    renderHistory(widget);
  }

  function renderHistory(widget) {
    const list = widget.querySelector("[data-ai-chatbot-history-list]");
    if (!list) return;
    list.replaceChildren();
    if (!state.conversations.length) {
      const empty = document.createElement("p");
      empty.className = "ai-chatbot-history-empty";
      empty.textContent = "Your conversations will appear here.";
      list.appendChild(empty);
      return;
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const weekAgo = today.getTime() - 6 * 24 * 60 * 60 * 1000;
    const groups = new Map([["Today", []], ["Previous 7 days", []], ["Older", []]]);
    state.conversations.forEach(function (conversation) {
      const date = new Date(conversation.updatedAt || 0);
      date.setHours(0, 0, 0, 0);
      const group = date.getTime() >= today.getTime() ? "Today" : date.getTime() >= weekAgo ? "Previous 7 days" : "Older";
      groups.get(group).push(conversation);
    });
    groups.forEach(function (conversations, title) {
      if (!conversations.length) return;
      const section = document.createElement("section");
      section.className = "ai-chatbot-history-group";
      const heading = document.createElement("h3");
      heading.textContent = title;
      section.appendChild(heading);
      conversations.forEach(function (conversation) {
        const row = document.createElement("div");
        row.className = "ai-chatbot-history-item" + (conversation.id === state.activeConversationId ? " is-active" : "");
        const open = document.createElement("button");
        open.className = "ai-chatbot-history-open";
        open.type = "button";
        open.dataset.aiConversationOpen = conversation.id;
        open.textContent = conversation.title || firstUserMessage(conversation.messages);
        open.setAttribute("aria-label", "Open chat: " + open.textContent);
        row.appendChild(open);
        section.appendChild(row);
      });
      list.appendChild(section);
    });
  }

  function beginNewChat(widget, input) {
    persistActiveConversation(widget);
    state.sessionId += 1;
    state.pendingRequests = 0;
    state.messages = [];
    state.activeConversationId = "";
    widget.classList.add("is-history-collapsed");
    const toggle = widget.querySelector("[data-ai-chatbot-history-toggle]");
    toggle.classList.remove("is-active");
    toggle.setAttribute("aria-expanded", "false");
    renderMessages(widget);
    renderHistory(widget);
    input.focus();
  }

  function openConversation(widget, input, conversationId) {
    const conversation = state.conversations.find(function (item) { return item.id === conversationId; });
    if (!conversation) return;
    state.sessionId += 1;
    state.pendingRequests = 0;
    state.activeConversationId = conversation.id;
    state.messages = conversation.messages.map(copyMessage);
    widget.classList.add("is-history-collapsed");
    const toggle = widget.querySelector("[data-ai-chatbot-history-toggle]");
    toggle.classList.remove("is-active");
    toggle.setAttribute("aria-expanded", "false");
    renderMessages(widget);
    renderHistory(widget);
    input.focus();
  }

  async function sendQuestion(widget, value) {
    const input = widget.querySelector("[data-chatbot-input]");
    const question = String(value || "").trim();
    if (!question) return;

    const sessionId = state.sessionId;
    const history = state.messages.filter(function (message) {
      return !message.pending && !message.excludeFromHistory;
    }).slice(-80).map(function (message) { return { role: message.role, content: message.content }; });
    const reportPage = document.querySelector(".sales-summary-live-page");
    const hasRelevantConversation = state.messages.some(function (message) {
      return message.role === "user" && !isTrivialMessage(message.content) && !isShortContextOnlyQuestion(message.content);
    });
    const salesSummaryConversation = shouldUseSalesSummary(question, history, reportPage);
    const quickReply = casualReply(question) ||
      (isShortContextOnlyQuestion(question) && !hasRelevantConversation ? "What would you like me to explain?" : "");
    const userMessage = { role: "user", content: question };
    ensureActiveConversation();
    input.value = "";
    state.messages.push(userMessage);
    addMessage(widget, "user", question);
    if (quickReply) {
      const answer = { role: "assistant", content: quickReply };
      state.messages.push(answer);
      addMessage(widget, "assistant", answer.content);
      persistActiveConversation(widget);
      input.focus();
      return;
    }

    const answer = { role: "assistant", content: "Sakamoto AI is thinking...", pending: true };
    state.messages.push(answer);
    const typing = addMessage(widget, "assistant", answer.content);
    typing.classList.add("ai-chatbot-status");
    state.pendingRequests += 1;
    setBusy(widget);

    try {
      let result;
      if (salesSummaryConversation) {
        if (!window.SakamotoApi || typeof window.SakamotoApi.askSalesSummaryQuestion !== "function") {
          throw new Error("Sakamoto AI is temporarily unavailable. Please try again in a moment.");
        }
        if (!window.SakamotoReportFilters || typeof window.SakamotoReportFilters.fromPage !== "function") {
          throw new Error("Sales Summary filters are unavailable. Refresh the report and try again.");
        }
        const reportFilters = window.SakamotoReportFilters.fromPage(reportPage);
        result = await window.SakamotoApi.askSalesSummaryQuestion(question, history, reportFilters);
      } else if (String(widget.dataset.role || "").toLowerCase() === "manager") {
        if (!window.SakamotoApi || typeof window.SakamotoApi.askManagerQuestionStream !== "function") {
          throw new Error("Sakamoto AI is temporarily unavailable. Please try again in a moment.");
        }
        result = await window.SakamotoApi.askManagerQuestionStream(question, history, function (partial) {
          if (sessionId !== state.sessionId) return;
          typing.classList.remove("ai-chatbot-status");
          renderMessageContent(typing.querySelector(".ai-chatbot-bubble"), partial);
        });
      } else {
        if (!window.SakamotoApi || typeof window.SakamotoApi.askOwnerQuestion !== "function") {
          throw new Error("Sakamoto AI is temporarily unavailable. Please try again in a moment.");
        }
        if (typeof window.SakamotoApi.askOwnerQuestionStream === "function") {
          result = await window.SakamotoApi.askOwnerQuestionStream(question, history, function (partial) {
            if (sessionId !== state.sessionId) return;
            typing.classList.remove("ai-chatbot-status");
            renderMessageContent(typing.querySelector(".ai-chatbot-bubble"), partial);
          });
        } else {
          result = await window.SakamotoApi.askOwnerQuestion(question, history);
        }
      }
      const reply = String(result && result.reply || "").trim();
      if (!reply) throw new Error("Sakamoto AI is temporarily unavailable. Please try again in a moment.");
      if (sessionId !== state.sessionId) return;
      const appliedFilters = result && result.appliedFilters;
      if (appliedFilters && window.SakamotoSalesSummaryReport &&
          typeof window.SakamotoSalesSummaryReport.setDateRange === "function") {
        window.SakamotoSalesSummaryReport.setDateRange(appliedFilters.startDate, appliedFilters.endDate);
      }
      answer.content = reply;
      answer.sources = normalizeMessageSources(result && result.sources);
      answer.pending = false;
      typing.classList.remove("ai-chatbot-status");
      renderMessageContent(typing.querySelector(".ai-chatbot-bubble"), reply);
      appendMessageSources(typing, answer.sources);
      persistActiveConversation(widget);
    } catch (error) {
      if (sessionId === state.sessionId) {
        const errorMessage = String(error && error.message || "");
        answer.content = /failed to fetch|networkerror|load failed|fetch failed/i.test(errorMessage)
          ? "Sakamoto AI is temporarily unavailable. Please try again in a moment."
          : errorMessage || "Sakamoto AI is temporarily unavailable. Please try again in a moment.";
        answer.pending = false;
        answer.excludeFromHistory = true;
        typing.classList.remove("ai-chatbot-status");
        renderMessageContent(typing.querySelector(".ai-chatbot-bubble"), answer.content);
        persistActiveConversation(widget);
      }
    } finally {
      state.pendingRequests = Math.max(0, state.pendingRequests - 1);
      setBusy(widget);
      input.focus();
    }
  }

  function setBusy(widget) {
    const busy = state.pendingRequests > 0;
    widget.classList.toggle("is-loading", busy);
    const input = widget.querySelector("[data-chatbot-input]");
    const send = widget.querySelector("[data-chatbot-send]");
    input.disabled = false;
    send.disabled = false;
  }

  function casualReply(question) {
    const normalized = String(question || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
    const collapsed = normalized.replace(/(.)\1{2,}/g, "$1$1").replace(/^(he[^ ]+)\b/, function (word) {
      return word === "hello" ? word : word.replace(/(.)\1+/g, "$1");
    });
    if (isGreetingMessage(collapsed)) {
      if (/^(?:gm|good ?mo)/.test(collapsed)) return "Good morning! How can I help you today?";
      if (/^good ?af/.test(collapsed)) return "Good afternoon! How can I help you today?";
      if (/^good ?ev/.test(collapsed)) return "Good evening! How can I help you today?";
      if (/^(?:hey|he|h)$/.test(collapsed) || /^hey /.test(collapsed)) return "Hey! How can I help you today?";
      if (/^(?:hello|helo|heelo|hel|hell)/.test(collapsed) || editDistanceAtMostOne(collapsed, "hello")) return "Hello! What can I help you with?";
      return "Hi! How can I help you today?";
    }
    if (/^(?:how are you|how are you doing)(?: today)?$/.test(normalized)) return "I’m doing well, thanks for asking! How can I help?";
    if (/^(?:thanks|thank you|thanks a lot|thank you very much)$/.test(normalized)) return "You’re welcome! Let me know if you need anything else.";
    if (/^(?:okay|ok|alright|all right)$/.test(normalized)) return "Okay!";
    if (/^(?:got it|understood)$/.test(normalized)) return "Got it!";
    if (/^(?:sure|no problem)$/.test(normalized)) return "Sure!";
    if (/^(?:you are welcome|you re welcome)$/.test(normalized)) return "Glad I could help!";
    if (/^(?:you are welcome|you re welcome)$/.test(normalized)) return "Glad I could help!";
    if (/^(?:sounds good|that is interesting|thats interesting|interesting|great|nice|cool|makes sense|all good)$/.test(normalized)) return "Glad to hear it! Let me know if you have another POS question.";
    if (/^(?:goodbye|bye|see you|take care|have a (?:good|great|nice) day)$/.test(normalized)) return "Goodbye! Feel free to ask if you need help later.";
    if (/^i appreciate it$|^that helps$|^thats helpful$/.test(normalized)) return "Glad I could help!";
    return "";
  }

  function isGreetingMessage(value) {
    if (value === "gm") return true;
    const parts = value.split(" ");
    const first = parts[0] || "";
    const rest = parts.slice(1).join(" ");
    if (editDistanceAtMostOne(first, "good") && parts.length === 2 &&
        ["morning", "afternoon", "evening"].some(function (word) {
          return editDistanceAtMostOne(parts[1], word) || (parts[1].length >= 2 && word.indexOf(parts[1]) === 0);
        })) return true;
    if (["", "there", "how are you", "how are you doing", "how are you today", "how are you doing today"].indexOf(rest) < 0) return false;
    if (["h", "he", "hel", "hell"].includes(first) && !rest) return true;
    if (["hi", "hello", "hey"].some(function (word) { return editDistanceAtMostOne(first, word); })) return true;
    if (editDistanceAtMostOne(first, "good")) {
      return ["morning", "afternoon", "evening"].some(function (word) {
        return editDistanceAtMostOne(parts[1] || "", word);
      });
    }
    return false;
  }

  function editDistanceAtMostOne(left, right) {
    if (left === right) return true;
    if (Math.abs(left.length - right.length) > 1) return false;
    var i = 0, j = 0, differences = 0;
    while (i < left.length && j < right.length) {
      if (left[i] === right[j]) { i += 1; j += 1; continue; }
      differences += 1;
      if (differences > 1) return false;
      if (left.length > right.length) i += 1;
      else if (right.length > left.length) j += 1;
      else { i += 1; j += 1; }
    }
    if (i < left.length || j < right.length) differences += 1;
    return differences <= 1;
  }

  function isTrivialMessage(message) {
    const normalized = String(message || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
    return Boolean(casualReply(message)) || /^(?:hi|hello|hey|hii|helo|heloo|heelo|helloo|gm|good morning|good afternoon|good evening|thanks|thank you|okay|ok|alright|all right|got it|understood|sure|no problem|goodbye|bye|see you|take care)$/.test(normalized);
  }

  function isShortContextOnlyQuestion(question) {
    const normalized = String(question || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
    return /^(?:why(?: (?:is|was|does|did|would|should) (?:it|that|this))?|how(?: (?:does|did|can) (?:it|that|this) work| much| many)?|where(?: (?:is|can i find) (?:it|that|this))?|when|who|what|what else|what about(?: it| this| that)?|how about(?: it| this| that)?|can you explain(?: it| that| this)?|can you say more|explain(?: it| that| this)?|where can i find it|what does (?:it|that|this) mean)$/.test(normalized);
  }

  function shouldUseSalesSummary(question, history, reportPage) {
    if (!reportPage) return false;
    if (isSalesSummaryTopic(question)) return true;
    if (!isContextualQuestion(question)) return false;
    for (let index = history.length - 1; index >= 0; index -= 1) {
      if (history[index].role !== "user" || isTrivialMessage(history[index].content) || isContextualQuestion(history[index].content)) continue;
      return isSalesSummaryTopic(history[index].content);
    }
    return false;
  }

  function isContextualQuestion(question) {
    return isShortContextOnlyQuestion(question) || isImplicitFollowUp(question) ||
      /\b(?:it|this|that|those|these|they|them|their|what about|how about|what happens|what if|who can access|can i edit|can i change|is it automatic|other branch|more details|more information)\b/i.test(question);
  }

  function isSalesSummaryTopic(question) {
    return /\b(?:sales summary|gross sales|net sales|gross profit|cost of goods|refunds?|discounts?|taxes|cashier filter|sales report|sales totals?|date range|date filter|chart|graph|trend|daily table|report export)\b/i.test(String(question || "")) ||
      /\b(?:view|compare|show|export)\b.{0,35}\b(?:sales|cashier|report|chart|totals?)\b/i.test(String(question || "")) ||
      /\b(?:cashier|employee)\b.{0,35}\b(?:sales|sell)\b|\b(?:how much|what (?:were|are)|total)\b.{0,25}\b(?:sales|gross|net|cashier|employee)\b/i.test(String(question || ""));
  }

  function isImplicitFollowUp(question) {
    const normalized = String(question || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
    return /^(?:(?:what|which) (?:info|information|details|fields) (?:do i need|should i provide|are required)|(?:what|which) (?:do|should|can) i (?:enter|provide|include|choose|select|fill in)(?: .*)?|what (?:else )?do i need)$/.test(normalized);
  }

  function renderMessages(widget) {
    const list = widget.querySelector("[data-chatbot-messages]");
    if (!state.messages.length) {
      const isSalesSummary = /\/reports\/sales-summary\.html$/i.test(String(window.location.pathname || ""));
      list.innerHTML = '<div class="ai-chatbot-empty"><span class="ai-chatbot-empty-icon">' + icons.assistant + '</span><strong>' +
        (isSalesSummary ? "Ask about Sales Summary" : "Ask about " + (String(widget.dataset.role || "Owner").toLowerCase() === "manager" ? "Manager" : "Owner") + " workflows") +
        '</strong><span>' + (isSalesSummary
          ? "I can explain the page, its filters, metrics, charts, table, exports, and related reports."
          : "I can explain verified " + (String(widget.dataset.role || "Owner").toLowerCase() === "manager" ? "Manager" : "Owner") + " pages, features, settings, and workflows.") + '</span></div>';
      return;
    }
    list.replaceChildren();
    state.messages.forEach(function (message) {
      addMessage(widget, message.role, message.content, message.sources);
    });
    list.scrollTop = list.scrollHeight;
  }

  function addMessage(widget, role, content, sources) {
    const list = widget.querySelector("[data-chatbot-messages]");
    const empty = list.querySelector(".ai-chatbot-empty");
    if (empty) empty.remove();
    const item = document.createElement("div");
    item.className = "ai-chatbot-message is-" + (role === "user" ? "user" : "assistant");
    const bubble = document.createElement("div");
    bubble.className = "ai-chatbot-bubble";
    renderMessageContent(bubble, content);
    item.appendChild(bubble);
    appendMessageSources(item, role === "assistant" ? sources : []);
    list.appendChild(item);
    list.scrollTop = list.scrollHeight;
    return item;
  }

  function normalizeMessageSources(value) {
    if (!Array.isArray(value)) return [];
    return Array.from(new Set(value.map(function (source) {
      return String(source || "").trim();
    }).filter(Boolean))).slice(0, 3);
  }

  function appendMessageSources(message, sources) {
    const labels = normalizeMessageSources(sources);
    if (!labels.length) return;
    const note = document.createElement("div");
    note.className = "ai-chatbot-source";
    note.textContent = "Sources: " + labels.join(", ");
    message.appendChild(note);
  }

  function renderMessageContent(bubble, content) {
    const text = String(content || "").replace(/\\([*_`#])/g, "$1").replace(/\n{3,}/g, "\n\n").trim();
    bubble.classList.add("ai-chatbot-rich");
    bubble.replaceChildren();
    if (!text) return;
    text.split(/\n\s*\n/).forEach(function (block) {
      const lines = block.split("\n").filter(Boolean);
      const isList = lines.every(function (line) { return /^\s*(?:[-*•]|\d+[.)])\s+/.test(line); });
      if (isList) {
        const ordered = /^\s*\d+[.)]/.test(lines[0]);
        const list = document.createElement(ordered ? "ol" : "ul");
        lines.forEach(function (line) {
          const item = document.createElement("li");
          appendInlineFormatting(item, line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ""));
          list.appendChild(item);
        });
        bubble.appendChild(list);
      } else if (lines.length === 1 && /^#{1,3}\s+/.test(lines[0])) {
        const heading = document.createElement("h4");
        appendInlineFormatting(heading, lines[0].replace(/^#{1,3}\s+/, ""));
        bubble.appendChild(heading);
      } else {
        const paragraph = document.createElement("p");
        appendInlineFormatting(paragraph, lines.join(" "));
        bubble.appendChild(paragraph);
      }
    });
  }

  function appendInlineFormatting(parent, text) {
    const pattern = /(\*\*|__)(.+?)\1|(?<!\*)\*([^*\n]+)\*(?!\*)|`([^`]+)`/g;
    let lastIndex = 0;
    let match;
    while ((match = pattern.exec(text))) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      const formatted = document.createElement(match[4] ? "code" : "strong");
      formatted.textContent = match[2] || match[3] || match[4];
      parent.appendChild(formatted);
      lastIndex = pattern.lastIndex;
    }
    parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }

  function destroy() {
    const widget = document.getElementById(WIDGET_ID);
    if (widget) widget.remove();
    state.messages = [];
    state.pendingRequests = 0;
    state.conversations = [];
    state.activeConversationId = "";
    state.storageKey = null;
    state.sessionId += 1;
  }

  window.SakamotoFloatingAiChatbot = { init: init, destroy: destroy };
})();
