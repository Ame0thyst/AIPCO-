import { v4 as uuidv4 } from 'uuid';

const SESSIONS_KEY = 'fg2rs_sessions';
const ACTIVE_SESSION_KEY = 'fg2rs_active_session';
const SESSION_EXPIRY = 7 * 24 * 60 * 60 * 1000; // 7 hari

export interface ChatFile {
  fileName: string;
  fileUrl: string;
  fileSize?: string;
  fileType?: string;
  openUrl?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  files?: ChatFile[];
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export const getAllSessions = (): ChatSession[] => {
  if (typeof window === 'undefined') return [];
  
  const sessions = localStorage.getItem(SESSIONS_KEY);
  if (!sessions) return [];
  
  try {
    const parsed: ChatSession[] = JSON.parse(sessions);
    // Filter expired sessions
    const validSessions = parsed.filter(
      (session) => Date.now() - session.updatedAt < SESSION_EXPIRY
    );
    
    if (validSessions.length !== parsed.length) {
      saveSessions(validSessions);
    }
    
    return validSessions.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
};

export const saveSessions = (sessions: ChatSession[]) => {
  if (typeof window === 'undefined') return;
  localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
};

export const getActiveSessionId = (): string | null => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(ACTIVE_SESSION_KEY);
};

export const setActiveSessionId = (sessionId: string) => {
  if (typeof window === 'undefined') return;
  localStorage.setItem(ACTIVE_SESSION_KEY, sessionId);
};

export const createNewSession = (): ChatSession => {
  const newSession: ChatSession = {
    id: uuidv4(),
    title: 'New Chat',
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  
  const sessions = getAllSessions();
  sessions.unshift(newSession);
  saveSessions(sessions);
  setActiveSessionId(newSession.id);
  
  return newSession;
};

export const getSessionById = (sessionId: string): ChatSession | null => {
  const sessions = getAllSessions();
  return sessions.find((s) => s.id === sessionId) || null;
};

export const updateSession = (sessionId: string, updates: Partial<ChatSession>) => {
  const sessions = getAllSessions();
  const index = sessions.findIndex((s) => s.id === sessionId);
  
  if (index !== -1) {
    sessions[index] = {
      ...sessions[index],
      ...updates,
      updatedAt: Date.now(),
    };
    saveSessions(sessions);
  }
};

export const deleteSession = (sessionId: string): string | null => {
  const sessions = getAllSessions();
  const filtered = sessions.filter((s) => s.id !== sessionId);
  saveSessions(filtered);
  
  if (getActiveSessionId() === sessionId) {
    const newActive = filtered[0];
    if (newActive) {
      setActiveSessionId(newActive.id);
      return newActive.id;
    } else {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
      return null;
    }
  }
  
  return getActiveSessionId();
};

export const addMessageToSession = (sessionId: string, message: ChatMessage) => {
  const session = getSessionById(sessionId);
  if (!session) return;
  
  session.messages.push(message);
  
  // Auto-generate title from first user message
  if (session.title === 'New Chat' && message.role === 'user') {
    session.title = message.content.slice(0, 30) + (message.content.length > 30 ? '...' : '');
  }
  
  updateSession(sessionId, session);
};

export const clearAllSessions = () => {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(SESSIONS_KEY);
  localStorage.removeItem(ACTIVE_SESSION_KEY);
};
