import { useEffect, useRef, useState } from 'react';
import AppHeader from '../components/Headers.jsx';
import ChatCard from '../components/ChatCards.jsx';
import RayMark, { RAY_NAME } from '../components/RayMark.jsx';
import { apiPost } from '../lib/api.js';
import { streamChat } from '../lib/chat.js';
import { useSession } from '../state/session.jsx';

const EXAMPLES = [
  'Find me a cardiologist in Manhattan who accepts Aetna.',
  'My patient needs a dermatologist in Brooklyn within two weeks.',
  'Did any of my patients book a time yet?',
];

const EMPTY = { conversationId: '', items: [] };

// The transcript is kept per browser tab, so a reload does not lose it.
function load(key) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (saved?.items) return { ...saved, items: saved.items.map((i) => (i.card ? { ...i, card: { ...i.card, sending: false } } : i)) };
  } catch {
    // unreadable or unavailable storage: start fresh
  }
  return EMPTY;
}

export default function Chat() {
  const { doctor } = useSession();
  const key = 'relay-chat-' + doctor.id;
  const [chat, setChat] = useState(() => load(key));
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState(null); // null when idle
  const running = useRef(null);
  const end = useRef(null);
  const busy = status !== null;
  // What Ray's icon shows: working on an answer, hearing the doctor type, or resting.
  const rayState = busy ? 'responding' : draft.trim() ? 'listening' : 'idle';

  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(chat));
    } catch {
      // storage can be unavailable
    }
  }, [key, chat]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [chat.items.length, status]);
  useEffect(() => () => running.current?.abort(), []);

  const add = (item) => setChat((c) => ({ ...c, items: [...c.items, item] }));
  const appendText = (text) => setChat((c) => {
    const last = c.items.at(-1);
    return last?.role === 'assistant'
      ? { ...c, items: [...c.items.slice(0, -1), { ...last, text: last.text + text }] }
      : { ...c, items: [...c.items, { role: 'assistant', text }] };
  });

  // The server hands out the conversation id. A different one than before means
  // it restarted and forgot the earlier messages.
  const joined = (id) => setChat((c) => {
    if (!c.conversationId || c.conversationId === id) return { ...c, conversationId: id };
    const note = { role: 'error', text: `The server restarted, so ${RAY_NAME} no longer remembers the earlier messages.` };
    return { conversationId: id, items: [...c.items.slice(0, -1), note, c.items.at(-1)] };
  });

  const ask = async (message) => {
    const text = message.trim();
    if (!text || running.current) return;
    setDraft('');
    add({ role: 'user', text });
    setStatus('Thinking');
    const controller = new AbortController();
    running.current = controller;
    try {
      await streamChat({
        conversationId: chat.conversationId,
        message: text,
        signal: controller.signal,
        onEvent: (event) => {
          if (controller.signal.aborted) return;
          if (event.type === 'conversation') joined(event.id);
          else if (event.type === 'status') setStatus(event.text);
          else if (event.type === 'text') appendText(event.text);
          else if (event.type === 'card') add({ role: 'card', card: event.card });
        },
      });
    } catch (error) {
      if (!controller.signal.aborted) {
        add({ role: 'error', text: error.message });
        setDraft(text);
      }
    } finally {
      if (running.current === controller) {
        running.current = null;
        setStatus(null);
      }
    }
  };

  // A card is known by its proposalId (the assistant's) or formId (the form).
  const cardId = (card) => card?.proposalId ?? card?.formId;
  const patchCard = (id, patch) => setChat((c) => ({
    ...c,
    items: c.items.map((i) => (i.card && cardId(i.card) === id ? { ...i, card: { ...i.card, ...patch } } : i)),
  }));

  // Tapping a doctor or time opens the referral form, without the assistant.
  const openForm = (spec) => add({ role: 'card', card: { kind: 'form', formId: crypto.randomUUID(), ...spec } });
  const closeForm = (formId) => setChat((c) => ({ ...c, items: c.items.filter((i) => i.card?.formId !== formId) }));

  const sendForm = async (formId, body) => {
    patchCard(formId, { sending: true, error: '' });
    try {
      const { conversationId, ...result } = await apiPost('/chat/referral', { ...body, formId, conversationId: chat.conversationId });
      patchCard(formId, { sending: false, result });
      joined(conversationId);
    } catch (error) {
      patchCard(formId, { sending: false, error: error.message });
    }
  };

  const send = async (proposalId) => {
    patchCard(proposalId, { sending: true, error: '' });
    try {
      const result = await apiPost('/chat/send', { conversationId: chat.conversationId, proposalId });
      patchCard(proposalId, { sending: false, result });
    } catch (error) {
      patchCard(proposalId, { sending: false, error: error.message });
    }
  };

  const newChat = () => {
    running.current?.abort();
    running.current = null;
    setStatus(null);
    setDraft('');
    setChat(EMPTY);
  };

  return (
    <div className="flex h-screen flex-col bg-ground">
      <AppHeader />
      <main className="min-h-0 flex-1 overflow-y-auto px-4">
        <div className="mx-auto flex w-full max-w-[760px] flex-col gap-4 py-4">
          {chat.items.length === 0 && (
            <div className="pt-10 text-center">
              <RayMark state={rayState} size={72} className="mx-auto mb-4" />
              <h1 className="wide text-h1 leading-[1.15] font-book text-balance">Who do you need to refer?</h1>
              <p className="mx-auto mt-2 max-w-[520px] text-balance text-muted">
                I'm {RAY_NAME}. Describe what the patient needs. I search NYC doctors, compare open times and recommend three options to text them.
              </p>
              <div className="mt-6 flex flex-col items-center gap-2">
                {EXAMPLES.map((e) => (
                  <button key={e} type="button" onClick={() => ask(e)} className="rounded-xl bg-white px-4 py-2.5 shadow-card hover:bg-tint">{e}</button>
                ))}
              </div>
            </div>
          )}
          {chat.items.map((item, i) => {
            if (item.role === 'user') return <div key={i} className="max-w-[85%] self-end rounded-2xl bg-brand px-4 py-2.5 break-words whitespace-pre-wrap text-white">{item.text}</div>;
            if (item.role === 'assistant') return <div key={i} className="flex items-start gap-3"><RayMark size={28} /><div className="min-w-0 flex-1 break-words whitespace-pre-wrap pt-0.5">{item.text.trim()}</div></div>;
            if (item.role === 'error') return <div key={i} role="alert" className="font-medium text-accent-ink">{item.text}</div>;
            return (
              <ChatCard
                key={cardId(item.card) ?? i}
                card={item.card}
                conversationId={chat.conversationId}
                busy={busy}
                onSend={send}
                onOpen={openForm}
                onClose={closeForm}
                onPatch={patchCard}
                onSendForm={sendForm}
              />
            );
          })}
          {busy && <div role="status" className="flex items-center gap-3"><RayMark state="responding" size={28} /><span className="label animate-blink">{status}...</span></div>}
          <div ref={end} />
        </div>
      </main>
      <form className="px-4 pt-2 pb-4" onSubmit={(e) => { e.preventDefault(); ask(draft); }}>
        <div className="mx-auto flex w-full max-w-[760px] items-end gap-2 rounded-2xl bg-white p-2 shadow-search">
          <RayMark state={rayState} size={32} className="ml-1 self-center" />
          <textarea
            rows={Math.min(5, draft.split('\n').length)}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                ask(draft);
              }
            }}
            maxLength={4000}
            aria-label="Message"
            placeholder={`Ask ${RAY_NAME} about a referral...`}
            className="min-w-0 flex-1 resize-none self-center bg-transparent px-3 py-2 focus:outline-none"
          />
          <button type="submit" className="btn-primary !h-10" disabled={busy || !draft.trim()}>Send</button>
        </div>
        <div className="mx-auto mt-2 flex max-w-[760px] justify-between gap-3">
          <span className="label">Times come from Google Calendar. Ratings and waits are sample data.</span>
          <button type="button" className="link text-small" onClick={newChat}>New chat</button>
        </div>
      </form>
    </div>
  );
}
