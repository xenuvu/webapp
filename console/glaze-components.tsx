// Adapted from Glaze UI StatusCallout and OptionCard, copyright 2026 Sumit Sharma.
// Local changes: German labels, native controls, and Klangatlas styles.
// Apache-2.0. See docs/licenses/glazeui-LICENSE.txt and glazeui-NOTICE.md.
import {CheckCircle2, CircleAlert, X} from "lucide-react";

export function StatusCallout({error, title, onDismiss}: {error:boolean; title:string; onDismiss?:()=>void}) {
  const Icon = error ? CircleAlert : CheckCircle2;
  return <section className={`feedback ${error ? "error":""}`} data-slot="status-callout" role={error ? "alert" : "status"}>
    <Icon aria-hidden="true"/>
    <strong>{title}</strong>
    {onDismiss && <button type="button" className="button icon" aria-label="Meldung schließen" onClick={onDismiss}><X/></button>}
  </section>;
}

export function OptionCard<K extends string>({name, value, checked, onValueChange, title, description}: {
  name:string; value:K; checked:boolean; onValueChange:(value:K)=>void; title:string; description:string;
}) {
  return <label data-slot="option-card" data-checked={checked}>
    <input type="radio" name={name} value={value} checked={checked} onChange={()=>onValueChange(value)}/>
    <span><strong>{title}</strong><small>{description}</small></span>
  </label>;
}
