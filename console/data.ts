import {useCallback, useEffect, useRef, useState} from "react";

export type Session = {
  session_id: string; name?: string; alias?: string; signed_in: number; expires: number;
  active: number; revoked: number; ip_address?: string; device?: string; location?: string;
  network?: string; geo_lat?: number | null; geo_lon?: number | null;
};
export type Dashboard = {
  paused: boolean; onlineUntil: number; publicDnsState?: "legacy"|"unconfigured"|"present"|"absent"|"unknown"; views: number; analytics: {today: string; days: {day: string; page_views: number}[]};
  code: {expires: number; sent: number; revealable: number} | null;
  me: {alias: string; owner: boolean; session_id: string; telegram?: {linked: number; username: string | null} | null};
  admins: {alias: string; email: string; created?: number; telegram_linked?: number; telegram_username?: string | null; telegram_maintain?: number; telegram_message?: number}[];
  logins: Session[]; adminSessions: Session[];
  assigned?: {id:string;label:string;expires:number}[];
};

export type Action = {
  title: string; description: string; path: string; fields?: Record<string, string>;
  danger?: boolean; leave?: boolean;
};

class RequestError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
async function request(path: string, options: RequestInit = {}) {
  const response = await fetch("/admin/" + path, {credentials: "same-origin", cache: "no-store", ...options});
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new RequestError(result?.message || (response.status === 403 ? "Die Sitzung ist abgelaufen oder der Zugriff ist gesperrt." : "Die Anfrage ist fehlgeschlagen."), response.status);
  }
  return result;
}
export function post(path: string, fields: Record<string, string> = {}) {
  return request(path, {method: "POST", body: new URLSearchParams(fields)});
}

export function useConsole(interval: number) {
  const [data, setData] = useState<Dashboard | null>(null);
  useEffect(()=>{
    if(!data?.onlineUntil || data.paused) return;
    const timer=setTimeout(()=>setData(previous=>previous?.onlineUntil===data.onlineUntil ? {...previous,paused:true,onlineUntil:0,publicDnsState: previous.publicDnsState === "present" ? "unknown" : previous.publicDnsState} : previous),Math.max(0,data.onlineUntil*1000-Date.now()));
    return ()=>clearTimeout(timer);
  },[data?.onlineUntil,data?.paused]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState(0);
  const [notice, setNotice] = useState<{text: string; error: boolean} | null>(null);
  const latest = useRef<AbortController | null>(null);
  const lock = useRef(false);

  const refresh = useCallback(async () => {
    latest.current?.abort();
    const controller = new AbortController();
    latest.current = controller;
    setLoading(true);
    try {
      const current = await request("data", {signal: controller.signal}) as Dashboard;
      if (controller.signal.aborted) return;
      setData(current);
      setError("");
      setUpdated(Date.now());
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error.status === 403) location.replace("/admin");
      else setError(error.message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
    return () => latest.current?.abort();
  }, [refresh]);
  useEffect(() => {
    if (!interval) return;
    const id = setInterval(() => {
      if (!document.hidden && !lock.current) void refresh();
    }, interval * 1000);
    return () => clearInterval(id);
  }, [interval, refresh]);

  async function act(action: Action) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const result = await post(action.path, action.fields);
      if (action.leave) location.replace("/admin");
      else {
        setNotice({text: result.message || "Änderung gespeichert.", error: false});
        await refresh();
      }
      return true;
    } catch (error) {
      setNotice({text: error.message, error: true});
      if (error.status === 403) void refresh();
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return {data, loading, busy, error, updated, notice, setNotice, refresh, act};
}
