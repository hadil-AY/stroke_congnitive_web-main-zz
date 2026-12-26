import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCheck, MessageCircle, Search, Send, UserRound } from 'lucide-react';
import { getChats, getMessages, markMessagesRead, sendMessage } from '../../services/dashboardApi';

function initials(name) {
  return (name || '؟').trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('');
}
function timeLabel(value) {
  if (!value) return '';
  const date = new Date(value);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  return sameDay
    ? date.toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('ar', { day: '2-digit', month: '2-digit' });
}
function dayLabel(value) {
  const date = new Date(value);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return 'اليوم';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'أمس';
  return date.toLocaleDateString('ar');
}

export default function Chats() {
  const requestedId = useMemo(() => {
    const raw = new URLSearchParams(window.location.search).get('patientId');
    return raw ? Number(raw) : null;
  }, []);
  const [chats, setChats] = useState([]);
  const [selectedId, setSelectedId] = useState(requestedId);
  const [messages, setMessages] = useState([]);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const messagesRef = useRef(null);

  const loadChats = () => getChats().then((r) => {
    setChats(r.items || []);
    setSelectedId((current) => {
      if (current && r.items.some((item) => item.patientId === current)) return current;
      return r.items[0]?.patientId ?? null;
    });
  }).catch((e) => setError(e.message)).finally(() => setLoading(false));

  const loadMessages = (patientId) => {
    if (!patientId) return Promise.resolve();
    return getMessages(patientId).then((r) => {
      setMessages(r.items || []);
      if (r.unread > 0) {
        markMessagesRead(patientId).then(loadChats).catch(() => {});
      }
    }).catch((e) => setError(e.message));
  };

  useEffect(() => { loadChats(); }, []);
  useEffect(() => {
    loadMessages(selectedId);
  }, [selectedId]);
  useEffect(() => {
    const timer = setInterval(() => {
      loadChats();
      if (selectedId) loadMessages(selectedId);
    }, 12000);
    return () => clearInterval(timer);
  }, [selectedId]);
  useEffect(() => {
    const box = messagesRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages]);

  const filtered = useMemo(() => {
    const term = query.trim();
    if (!term) return chats;
    return chats.filter((chat) => `${chat.name} ${chat.patientCode}`.includes(term));
  }, [chats, query]);

  const selected = chats.find((chat) => chat.patientId === selectedId) || null;
  const totalUnread = chats.reduce((total, chat) => total + (chat.unread || 0), 0);

  async function submit(event) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !selectedId || sending) return;
    setSending(true);
    try {
      await sendMessage(selectedId, text);
      setDraft('');
      await loadMessages(selectedId);
      await loadChats();
    } catch (e) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="chats-page">
      <div className="page-intro chats-intro">
        <div>
          <h1>المحادثات</h1>
          <p>تواصل مباشر بين المعالج والمرضى لمتابعة الحالة والتمارين والملاحظات.</p>
        </div>
        <div className="chat-summary">
          <span className="chat-summary-icon"><MessageCircle size={19} /></span>
          <div>
            <span>رسائل غير مقروءة</span>
            <strong>{totalUnread}</strong>
            <small>{chats.length} محادثة</small>
          </div>
          <span className="chat-summary-icon green"><CheckCheck size={18} /></span>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="chat-layout">
        <aside className="panel chat-list">
          <div className="chat-list-head">
            <div className="search-box">
              <Search size={15} />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث عن مريض..." />
            </div>
          </div>
          <div className="chat-threads">
            {loading && <div className="empty-state">جارٍ تحميل المحادثات…</div>}
            {!loading && filtered.length === 0 && <div className="empty-state">لا توجد محادثات.</div>}
            {filtered.map((chat) => (
              <button
                key={chat.patientId}
                type="button"
                className={`chat-thread ${chat.patientId === selectedId ? 'active' : ''}`}
                onClick={() => setSelectedId(chat.patientId)}
              >
                <span className="chat-avatar">{initials(chat.name)}</span>
                <span className="chat-thread-copy">
                  <span className="chat-thread-title">
                    <b>{chat.name}</b>
                    <small>{timeLabel(chat.lastAt)}</small>
                  </span>
                  <span className="chat-thread-preview">
                    {chat.lastMessage ? chat.lastMessage.text : 'لا توجد رسائل بعد — ابدأ المحادثة'}
                  </span>
                </span>
                {chat.unread > 0 && <span className="chat-unread">{chat.unread}</span>}
              </button>
            ))}
          </div>
        </aside>

        <section className="panel chat-panel">
          {selected ? (
            <>
              <header className="chat-header">
                <span className="chat-avatar large">{initials(selected.name)}</span>
                <div className="chat-header-copy">
                  <strong>{selected.name}</strong>
                  <small>{selected.patientCode} · {selected.status}</small>
                </div>
                <Link className="secondary-button" to={`/therapist/patients/${selected.patientId}`}>
                  <UserRound size={15} /> ملف المريض
                </Link>
              </header>

              <div className="chat-messages" ref={messagesRef}>
                {messages.length === 0 && (
                  <div className="empty-state">لا توجد رسائل بعد. اكتب أول رسالة للمريض.</div>
                )}
                {messages.map((message, index) => {
                  const showDay = index === 0 || new Date(messages[index - 1].sentAt).toDateString() !== new Date(message.sentAt).toDateString();
                  const fromDoctor = message.fromDoctor;
                  return (
                    <div key={message.id}>
                      {showDay && <div className="chat-day">{dayLabel(message.sentAt)}</div>}
                      <div className={`chat-row ${fromDoctor ? 'mine' : 'theirs'}`}>
                        <div className="chat-bubble">
                          {!fromDoctor && <span className="chat-sender">{message.senderName}</span>}
                          <p>{message.text}</p>
                          <span className="chat-time">
                            {timeLabel(message.sentAt)}
                            {fromDoctor && <CheckCheck size={12} />}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <form className="chat-composer" onSubmit={submit}>
                <input
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="اكتب رسالتك للمريض..."
                  maxLength={2000}
                />
                <button className="primary-button" type="submit" disabled={!draft.trim() || sending}>
                  <Send size={16} /> إرسال
                </button>
              </form>
            </>
          ) : (
            <div className="empty-state">اختر محادثة من القائمة للبدء.</div>
          )}
        </section>
      </div>
    </div>
  );
}
