import {useRef, useState} from "react";
import {Pause, Play} from "lucide-react";

function time(seconds: number) {
  if (!Number.isFinite(seconds)) return "0:00";
  const minutes = Math.floor(seconds / 60);
  return minutes + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
}

export function Player({src, track, onListen}: {src: string; track: string; onListen: () => void}) {
  const element = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [length, setLength] = useState(0);
  const [position, setPosition] = useState(0);
  const [error, setError] = useState(false);

  async function toggle() {
    const audio = element.current;
    if (!audio) return;
    if (!audio.paused) { audio.pause(); return; }
    setError(false);
    try { await audio.play(); } catch { setError(true); }
  }

  return <section className="listening" aria-label="Hörbeispiel">
    <audio ref={element} src={src} preload="metadata" onDurationChange={event => {
      const duration = event.currentTarget.duration;
      setLength(Number.isFinite(duration) ? duration : 0);
    }} onTimeUpdate={event => setPosition(event.currentTarget.currentTime)}
      onPlay={() => {setPlaying(true); onListen();}} onPause={() => setPlaying(false)}
      onEnded={() => setPlaying(false)} onError={() => setError(true)}/>
    <div className="listen-controls">
      <button className="dusk-button dusk-button--primary listen-play" type="button" onClick={toggle}
        aria-label={playing ? "Hörbeispiel pausieren" : "Hörbeispiel abspielen"}>
        {playing ? <Pause size={18} aria-hidden="true"/> : <Play size={18} aria-hidden="true"/>}
      </button>
      <div className="listen-track">
        <p>{track}</p>
        <input aria-label="Position im Hörbeispiel" aria-valuetext={time(position)} type="range"
          min={0} max={length || 1} step=".05" value={position} disabled={length <= 0}
          onChange={event => {
            const seconds = Number(event.currentTarget.value);
            if (element.current) element.current.currentTime = seconds;
            setPosition(seconds);
          }}/>
      </div>
      <span className="listen-time">{time(position)} / {time(length)}</span>
    </div>
    {error && <p className="listen-error" role="status">Das Hörbeispiel konnte nicht geladen werden. Versuche es erneut.</p>}
  </section>;
}
