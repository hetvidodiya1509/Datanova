import { useApp } from '../state/store';

export default function Toasts() {
  const { state } = useApp();
  return (
    <div className="toast-wrap">
      {state.toasts.map((t) => (
        <div className="toast" key={t.id}>{t.msg}</div>
      ))}
    </div>
  );
}
