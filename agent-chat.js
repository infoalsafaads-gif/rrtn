"use strict";

// The public agent ID can be embedded. The provider enforces the site's origin.
function createCompanyChat(agentId) {
  const endpoint = new URL("wss://api.elevenlabs.io/v1/convai/conversation");
  endpoint.searchParams.set("agent_id", agentId);

  let socket;
  let ready = false;
  let sessionLanguage;
  let pending;
  let idleTimer;
  const history = [];
  const languageNames = {
    ar: "Arabic",
    en: "English",
    zh: "Simplified Chinese",
  };

  function disconnect(error) {
    clearTimeout(idleTimer);
    const connection = socket;
    socket = undefined;
    ready = false;
    sessionLanguage = undefined;
    if (connection && connection.readyState < WebSocket.CLOSING) {
      connection.close();
    }
    if (pending) {
      const { reject, timeout } = pending;
      pending = undefined;
      clearTimeout(timeout);
      reject(error || new Error("The agent disconnected."));
    }
  }

  function send(message) {
    socket.send(JSON.stringify(message));
  }

  function sendQuestion() {
    send({ type: "user_message", text: pending.question });
  }

  function connect(language) {
    const connection = new WebSocket(endpoint);
    socket = connection;
    sessionLanguage = language;
    connection.addEventListener("open", () => {
      if (connection !== socket) return;
      send({
        type: "conversation_initiation_client_data",
        conversation_config_override: {
          agent: { language },
          conversation: { text_only: true },
        },
      });
    });
    connection.addEventListener("message", ({ data }) => {
      if (connection !== socket) return;
      let message;
      try {
        message = JSON.parse(data);
      } catch {
        return;
      }

      if (!message || typeof message.type !== "string") return;
      if (message.type === "ping") {
        send({ type: "pong", event_id: message.ping_event.event_id });
      } else if (message.type === "conversation_initiation_metadata") {
        ready = true;
        if (history.length) {
          send({
            type: "contextual_update",
            text:
              "The reply language for the upcoming turn is " +
              languageNames[language] +
              ". " +
              "Previous turns follow for topic context only. Use your instructions for company facts. " +
              JSON.stringify(history),
          });
        }
        sendQuestion();
      } else if (message.type === "client_error") {
        disconnect(new Error("The agent could not answer."));
      } else if (message.type === "agent_response" && pending) {
        const response = message.agent_response_event;
        const text = response?.agent_response?.trim();
        if (
          !text ||
          (response.response_type && response.response_type !== "text")
        ) {
          return;
        }
        const { question, resolve, timeout } = pending;
        history.push({ user: question, assistant: text.slice(0, 1200) });
        if (history.length > 4) history.shift();
        pending = undefined;
        clearTimeout(timeout);
        idleTimer = setTimeout(disconnect, 120000);
        resolve(text);
      }
    });
    const connectionLost = () => {
      if (connection === socket) disconnect();
    };
    connection.addEventListener("close", connectionLost);
    connection.addEventListener("error", connectionLost);
  }

  return {
    ask(question, language) {
      if (pending) return Promise.reject(new Error("A reply is in progress."));
      if (socket && sessionLanguage !== language) disconnect();
      clearTimeout(idleTimer);
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(
          () => disconnect(new Error("The agent did not respond in time.")),
          16000,
        );
        pending = { question, resolve, reject, timeout };
        try {
          if (ready && socket.readyState === WebSocket.OPEN) sendQuestion();
          else connect(language);
        } catch (error) {
          disconnect(error);
        }
      });
    },
  };
}
