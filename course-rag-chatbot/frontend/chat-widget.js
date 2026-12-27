(function () {
  'use strict';

  const config = window.NEXA_CHAT_CONFIG || {};
  const apiEndpoint =
    config.apiEndpoint || 'http://127.0.0.1:8000/api/chat';
  const welcomeMessage =
    config.welcomeMessage ||
    'Hi! I can help with the course syllabus, audience, fees, and registration.';

  const starterPrompts = [
    'What is the course syllabus?',
    'Who is this course for?',
    'What are the fees and batch dates?',
    'How do I register?',
  ];

  function escapeHtml(value) {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function renderMarkdown(markdown) {
    let html = escapeHtml(String(markdown));
    html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/(^|\n)[-*]\s+(.+)/g, '$1<li>$2</li>');
    html = html.replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>');
    html = html.replace(/\n{2,}/g, '</p><p>');
    html = html.replace(/\n/g, '<br>');
    return `<p>${html}</p>`;
  }

  function createWidget() {
    const root = document.createElement('div');
    root.className = 'nexa-chat-widget';
    root.innerHTML = `
      <section class="nexa-chat-drawer" id="nexa-chat-drawer" aria-label="Course chat" hidden>
        <header class="nexa-chat-header">
          <div>
            <h2 class="nexa-chat-title">Course Assistant</h2>
            <p class="nexa-chat-subtitle">Ask about the course</p>
          </div>
          <button class="nexa-chat-close" type="button" aria-label="Close chat">&times;</button>
        </header>
        <div class="nexa-chat-messages" id="nexa-chat-messages" aria-live="polite"></div>
        <div class="nexa-chat-chips" aria-label="Suggested questions"></div>
        <form class="nexa-chat-form">
          <input
            class="nexa-chat-input"
            name="message"
            maxlength="500"
            autocomplete="off"
            aria-label="Type your course question"
            placeholder="Ask a course question..."
          >
          <button class="nexa-chat-send" type="submit" aria-label="Send message">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M3 20L21 12L3 4V10L16 12L3 14V20Z" fill="currentColor"/>
            </svg>
          </button>
        </form>
      </section>
      <button class="nexa-chat-button" type="button" aria-label="Open course chat" aria-expanded="false">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M21 11.5C21 16.75 16.75 21 11.5 21C9.75 21 8.1 20.52 6.7 19.68L3 21L4.32 17.3C3.48 15.9 3 14.25 3 12.5C3 7.25 7.25 3 12.5 3H21V11.5Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
        </svg>
      </button>
    `;
    document.body.appendChild(root);
    return root;
  }

  function init() {
    const root = createWidget();
    const button = root.querySelector('.nexa-chat-button');
    const drawer = root.querySelector('.nexa-chat-drawer');
    const closeButton = root.querySelector('.nexa-chat-close');
    const messages = root.querySelector('.nexa-chat-messages');
    const chips = root.querySelector('.nexa-chat-chips');
    const form = root.querySelector('.nexa-chat-form');
    const input = root.querySelector('.nexa-chat-input');
    const sendButton = root.querySelector('.nexa-chat-send');

    addMessage('assistant', welcomeMessage);

    starterPrompts.forEach((prompt) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'nexa-chat-chip';
      chip.textContent = prompt;
      chip.addEventListener('click', () => sendMessage(prompt));
      chips.appendChild(chip);
    });

    function setOpen(open) {
      drawer.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      if (open) {
        input.focus();
      }
    }

    function addMessage(role, content) {
      const message = document.createElement('div');
      message.className = `nexa-chat-message ${role}`;
      if (role === 'assistant') {
        message.innerHTML = renderMarkdown(content);
      } else {
        message.textContent = content;
      }
      messages.appendChild(message);
      messages.scrollTop = messages.scrollHeight;
      return message;
    }

    function setBusy(busy) {
      input.disabled = busy;
      sendButton.disabled = busy;
      chips.querySelectorAll('button').forEach((chip) => {
        chip.disabled = busy;
      });
    }

    async function sendMessage(message) {
      const cleanMessage = message.trim();
      if (!cleanMessage || sendButton.disabled) return;

      setOpen(true);
      addMessage('user', cleanMessage);
      input.value = '';
      setBusy(true);

      const typing = document.createElement('div');
      typing.className = 'nexa-chat-message assistant';
      typing.innerHTML =
        '<span class="nexa-chat-typing" aria-label="Typing"><span></span><span></span><span></span></span>';
      messages.appendChild(typing);
      messages.scrollTop = messages.scrollHeight;

      try {
        const response = await fetch(apiEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: cleanMessage }),
        });
        const data = await response.json().catch(() => ({}));
        typing.remove();

        if (response.status === 429) {
          addMessage(
            'error',
            'You have sent several questions recently. Please wait a minute and try again.'
          );
        } else if (!response.ok) {
          throw new Error(data.detail || 'The chat service is unavailable.');
        } else {
          addMessage('assistant', data.answer || 'I could not generate a response.');
        }
      } catch (error) {
        typing.remove();
        addMessage(
          'error',
          'Sorry, the chat service is unavailable right now. Please try again shortly.'
        );
      } finally {
        setBusy(false);
        input.focus();
      }
    }

    button.addEventListener('click', () => setOpen(drawer.hidden));
    closeButton.addEventListener('click', () => setOpen(false));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      sendMessage(input.value);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !drawer.hidden) setOpen(false);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
