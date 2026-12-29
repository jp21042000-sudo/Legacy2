export type PageId =
  | "dashboard"
  | "campaigns"
  | "battle"
  | "review"
  | "radar"
  | "library"
  | "admin"
  | "settings";

interface SidebarProps {
  page: PageId;
  onNavigate: (page: PageId) => void;
}

const items: Array<{ id: PageId; icon: string; label: string }> = [
  { id: "dashboard", icon: "⌂", label: "Central" },
  { id: "campaigns", icon: "◈", label: "Campanhas" },
  { id: "battle", icon: "⚔", label: "Batalhas" },
  { id: "review", icon: "↻", label: "Revisão" },
  { id: "radar", icon: "◉", label: "Radar" },
  { id: "library", icon: "▤", label: "Biblioteca" },
  { id: "admin", icon: "⚙", label: "Banco" },
  { id: "settings", icon: "☷", label: "Dados" }
];

export function Sidebar({ page, onNavigate }: SidebarProps) {
  return (
    <>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">CL</div>
          <div>
            <div className="brand-name">CUIABÁ LEGACY</div>
            <div className="brand-sub">Operação Aprovação</div>
          </div>
        </div>
        <div className="nav-label">Central de comando</div>
        <nav className="nav-list" aria-label="Navegação principal">
          {items.map(item => (
            <button
              className={`nav-button ${page === item.id ? "active" : ""}`}
              key={item.id}
              onClick={() => onNavigate(item.id)}
              type="button"
            >
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="side-info">
            <strong>PROTOCOLO DE FIDELIDADE</strong>
            <span>O edital e suas retificações são a referência. Questões oficiais precisam de fonte.</span>
          </div>
          <div className="small muted">Progresso local · versão MVP</div>
        </div>
      </aside>
      <nav className="mobile-nav" aria-label="Navegação móvel">
        {items.slice(0, 5).map(item => (
          <button
            className={`nav-button ${page === item.id ? "active" : ""}`}
            key={item.id}
            onClick={() => onNavigate(item.id)}
            type="button"
          >
            <span className="nav-icon" aria-hidden="true">{item.icon}</span>
            {item.label}
          </button>
        ))}
      </nav>
    </>
  );
}
