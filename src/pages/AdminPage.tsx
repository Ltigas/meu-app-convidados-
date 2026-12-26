import { useEffect, useState, useRef } from "react";
import QRCode from "qrcode";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { Link, useNavigate } from "react-router-dom";
import type { Guest, Scan } from "../types";
import styles from "./AdminPage.module.css";

type Tab = "guests" | "scans";

export default function AdminPage() {
  const { signOut, user } = useAuth();
  const navigate = useNavigate();
  const isDemoAdmin = user?.user_metadata?.dataset === "demo";
  const guestTable = isDemoAdmin ? "demo_guests" : "guests";

  const [tab, setTab] = useState<Tab>("guests");
  const [guests, setGuests] = useState<Guest[]>([]);
  const [scans, setScans] = useState<Scan[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  // Add guest form
  const [showForm, setShowForm] = useState(false);
  const [formName, setFormName] = useState("");
  const [formAdults, setFormAdults] = useState("1");
  const [formChildren, setFormChildren] = useState("0");
  const [formEmail, setFormEmail] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formWalkin, setFormWalkin] = useState(false);
  const [formError, setFormError] = useState("");
  const [formLoading, setFormLoading] = useState(false);

  // QR preview modal
  const [qrGuest, setQrGuest] = useState<Guest | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // CSV import
  const fileRef = useRef<HTMLInputElement>(null);
  const [importStatus, setImportStatus] = useState("");

  useEffect(() => {
    fetchAll();
  }, []);

  async function fetchAll() {
    setLoading(true);
    const guestRes = await supabase
      .from(guestTable)
      .select("*")
      .order("created_at", { ascending: false });
    const scanRes = isDemoAdmin
      ? { data: [], error: null }
      : await supabase
          .from("scans")
          .select("*, guests(name, party_size)")
          .order("scanned_at", { ascending: false })
          .limit(200);
    if (guestRes.data) setGuests(guestRes.data as Guest[]);
    if (scanRes.data) setScans(scanRes.data as Scan[]);
    setLoading(false);
  }

  async function addGuest() {
    if (!formName.trim()) {
      setFormError("Name is required.");
      return;
    }
    const adults = parseInt(formAdults) || 0;
    const children = parseInt(formChildren) || 0;
    const size = adults + children;
    if (size < 1 || size > 50) {
      setFormError("Total (adultos + crianças) deve ser entre 1 e 50.");
      return;
    }

    setFormLoading(true);
    setFormError("");
    const { error } = await supabase.from(guestTable).insert({
      name: formName.trim(),
      party_size: size,
      adult_count: adults,
      child_count: children,
      email: formEmail.trim() || null,
      notes: formNotes.trim() || null,
      is_walkin: formWalkin,
      walkin_note: formWalkin ? formNotes.trim() || null : null,
    });
    setFormLoading(false);

    if (error) {
      setFormError("Failed to add guest. Try again.");
      return;
    }

    setFormName("");
    setFormAdults("1");
    setFormChildren("0");
    setFormEmail("");
    setFormNotes("");
    setFormWalkin(false);
    setShowForm(false);
    fetchAll();
  }

  async function deleteGuest(id: string) {
    if (!confirm("Delete this guest? Their scan history will also be removed."))
      return;
    await supabase.from(guestTable).delete().eq("id", id);
    setGuests((g) => g.filter((x) => x.id !== id));
    if (qrGuest?.id === id) setQrGuest(null);
  }

  async function openQr(guest: Guest) {
    setQrGuest(guest);
    const dataUrl = await QRCode.toDataURL(guest.id, {
      width: 400,
      margin: 2,
      color: { dark: "#000000", light: "#ffffff" },
    });
    setQrDataUrl(dataUrl);
  }

  function downloadQr(guest: Guest) {
    const link = document.createElement("a");
    link.download = `${guest.name.replace(/\s+/g, "-")}-ticket.png`;
    link.href = qrDataUrl;
    link.click();
  }

  async function downloadAllQrs() {
    for (let i = 0; i < guests.length; i++) {
      const g = guests[i];
      const dataUrl = await QRCode.toDataURL(g.id, {
        width: 400,
        margin: 2,
        color: { dark: "#000000", light: "#ffffff" },
      });
      const link = document.createElement("a");
      link.download = `${g.name.replace(/\s+/g, "-")}-ticket.png`;
      link.href = dataUrl;
      link.click();
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  async function handleCsvImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportStatus("Importing…");
    const text = await file.text();
    const lines = text.trim().split("\n").slice(1);

    const rows = lines
      .map((line) => {
        const [name, adults, children, email, notes] = line
          .split(",")
          .map((s) => s.trim().replace(/^"|"$/g, ""));
        const a = parseInt(adults) || 1;
        const c = parseInt(children) || 0;
        return {
          name,
          party_size: a + c,
          adult_count: a,
          child_count: c,
          email: email || null,
          notes: notes || null,
        };
      })
      .filter((r) => r.name);

    if (rows.length === 0) {
      setImportStatus("No valid rows found. Check CSV format.");
      return;
    }

    const { error } = await supabase.from(guestTable).insert(rows);
    if (error) {
      setImportStatus(`Import failed: ${error.message}`);
    } else {
      setImportStatus(`${rows.length} guests imported.`);
      fetchAll();
    }

    if (fileRef.current) fileRef.current.value = "";
    setTimeout(() => setImportStatus(""), 4000);
  }

  const filteredGuests = guests.filter(
    (g) =>
      g.name.toLowerCase().includes(search.toLowerCase()) ||
      g.email?.toLowerCase().includes(search.toLowerCase()),
  );

  const checkedInIds = new Set(
    scans.filter((s) => s.status === "valid").map((s) => s.guest_id),
  );
  const checkedInCount = checkedInIds.size;

  function handleSignOut() {
    signOut();
    navigate("/login");
  }

  return (
    <div className={styles.page}>
      {/* Sidebar */}
      <aside className={styles.sidebar}>
        <div className={styles.sidebarTop}>
          <div className={styles.brand}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="3" y="3" width="7" height="7" rx="1" />
              <rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" />
              <path d="M14 14h.01M18 14h.01M14 18h.01M18 18h.01" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <span>Guest Admin</span>
          </div>

          <nav className={styles.nav}>
            <button
              className={`${styles.navItem} ${tab === "guests" ? styles.active : ""}`}
              onClick={() => setTab("guests")}
            >
              Guests
              <span className={styles.navBadge}>{guests.length}</span>
            </button>

            <button
              className={`${styles.navItem} ${tab === "scans" ? styles.active : ""}`}
              onClick={() => setTab("scans")}
            >
              Scan log
              <span className={styles.navBadge}>{scans.length}</span>
            </button>

            <Link
              className={styles.navItem}
              to="/dashboard"
              style={{ textDecoration: "none" }}
            >
              Dashboard
            </Link>
          </nav>
        </div>

        <div className={styles.sidebarStats}>
          <div className={styles.stat}>
            <span className={styles.statNum}>{guests.length}</span>
            <span className={styles.statLabel}>total guests</span>
          </div>
          <div className={styles.statDivider} />
          <div className={styles.stat}>
            <span className={styles.statNum} style={{ color: "var(--green)" }}>
              {checkedInCount}
            </span>
            <span className={styles.statLabel}>checked in</span>
          </div>
        </div>

        <div className={styles.sidebarBottom}>
          <p className={styles.userEmail}>{user?.email}</p>
          <Link className={styles.homeBtn} to="/">
            Main page
          </Link>
          <button className={styles.signOutBtn} onClick={handleSignOut}>
            Sign out
          </button>
        </div>
      </aside>

      {/* Main */}
      <main className={styles.main}>
        {tab === "guests" && (
          <>
            <div className={styles.toolbar}>
              <input
                type="search"
                className={styles.search}
                placeholder="Search guests…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className={styles.toolbarActions}>
                {importStatus && (
                  <span className={styles.importStatus}>{importStatus}</span>
                )}
                <label className={styles.csvLabel}>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".csv"
                    className={styles.hiddenInput}
                    onChange={handleCsvImport}
                  />
                  Import CSV
                </label>
                <button
                  className={styles.btnSecondary}
                  onClick={downloadAllQrs}
                  disabled={guests.length === 0}
                >
                  Download all QRs
                </button>
                <button
                  className={styles.btnPrimary}
                  onClick={() => setShowForm(true)}
                >
                  + Add guest
                </button>
              </div>
            </div>

            <p className={styles.csvHint}>
              CSV format: <code>name, adults, children, email, notes</code>
            </p>

            {loading ? (
              <div className={styles.loading}>Loading…</div>
            ) : filteredGuests.length === 0 ? (
              <div className={styles.empty}>
                {search
                  ? "No guests match your search."
                  : "No guests yet. Add your first guest above."}
              </div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Adultos</th>
                      <th>Crianças</th>
                      <th>Total</th>
                      <th>Status</th>
                      <th>Email</th>
                      <th>Notes</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredGuests.map((guest) => {
                      const checked = checkedInIds.has(guest.id);
                      return (
                        <tr key={guest.id}>
                          <td className={styles.nameCell}>
                            {guest.name}
                            {guest.is_walkin && (
                              <span
                                style={{
                                  marginLeft: 8,
                                  fontSize: 11,
                                  padding: "2px 6px",
                                  borderRadius: 4,
                                  background: "#fef3c7",
                                  color: "#92400e",
                                }}
                              >
                                Fora da lista
                              </span>
                            )}
                          </td>
                          <td>{guest.adult_count ?? "—"}</td>
                          <td>{guest.child_count ?? "—"}</td>
                          <td>{guest.party_size}</td>
                          <td>
                            <span
                              className={`${styles.statusPill} ${checked ? styles.checked : styles.notChecked}`}
                            >
                              {checked ? "Checked in" : "Pending"}
                            </span>
                          </td>
                          <td className={styles.emailCell}>
                            {guest.email || "—"}
                          </td>
                          <td className={styles.notesCell}>
                            {guest.walkin_note || guest.notes || "—"}
                          </td>
                          <td>
                            <div className={styles.actions}>
                              <button
                                className={styles.actionBtn}
                                onClick={() => openQr(guest)}
                              >
                                QR code
                              </button>
                              <button
                                className={`${styles.actionBtn} ${styles.danger}`}
                                onClick={() => deleteGuest(guest.id)}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === "scans" && (
          <>
            <div className={styles.toolbar}>
              <h2 className={styles.tabTitle}>Scan log</h2>
              <button className={styles.btnSecondary} onClick={fetchAll}>
                Refresh
              </button>
            </div>

            {loading ? (
              <div className={styles.loading}>Loading…</div>
            ) : scans.length === 0 ? (
              <div className={styles.empty}>No scans recorded yet.</div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Guest</th>
                      <th>Party size</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scans.map((scan) => (
                      <tr key={scan.id}>
                        <td className={styles.timeCell}>
                          {new Date(scan.scanned_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                          })}
                        </td>
                        <td className={styles.nameCell}>
                          {scan.guests?.name ?? "Unknown"}
                        </td>
                        <td>{scan.guests?.party_size ?? "—"}</td>
                        <td>
                          <span
                            className={`${styles.statusPill} ${
                              scan.status === "valid"
                                ? styles.checked
                                : scan.status === "already_scanned"
                                  ? styles.alreadyScanned
                                  : styles.invalidPill
                            }`}
                          >
                            {scan.status === "valid"
                              ? "Valid"
                              : scan.status === "already_scanned"
                                ? "Duplicate"
                                : "Invalid"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </main>

      {/* Add Guest Modal */}
      {showForm && (
        <div className={styles.overlay} onClick={() => setShowForm(false)}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>Add guest</h2>
              <button
                className={styles.closeBtn}
                onClick={() => setShowForm(false)}
              >
                ✕
              </button>
            </div>

            <div className={styles.modalBody}>
              <div className={styles.field}>
                <label className={styles.label}>Name *</label>
                <input
                  className={styles.input}
                  type="text"
                  value={formName}
                  onChange={(e) => {
                    setFormName(e.target.value);
                    setFormError("");
                  }}
                  placeholder="Jane Smith"
                  autoFocus
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label}>Qtd. adultos *</label>
                <input
                  className={styles.input}
                  type="number"
                  min="0"
                  max="50"
                  value={formAdults}
                  onChange={(e) => setFormAdults(e.target.value)}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label}>Qtd. crianças</label>
                <input
                  className={styles.input}
                  type="number"
                  min="0"
                  max="50"
                  value={formChildren}
                  onChange={(e) => setFormChildren(e.target.value)}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label}>Email (optional)</label>
                <input
                  className={styles.input}
                  type="email"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="jane@example.com"
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label}>Notes (optional)</label>
                <input
                  className={styles.input}
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="VIP, dietary restrictions, etc."
                />
              </div>

              <div className={styles.field}>
                <label
                  className={styles.label}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={formWalkin}
                    onChange={(e) => setFormWalkin(e.target.checked)}
                  />
                  Convidado fora da lista (walk-in)
                </label>
              </div>

              {formError && <p className={styles.formError}>{formError}</p>}
            </div>

            <div className={styles.modalFooter}>
              <button
                className={styles.btnSecondary}
                onClick={() => setShowForm(false)}
              >
                Cancel
              </button>
              <button
                className={styles.btnPrimary}
                onClick={addGuest}
                disabled={formLoading}
              >
                {formLoading ? "Adding…" : "Add guest"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QR Code Modal */}
      {qrGuest && (
        <div className={styles.overlay} onClick={() => setQrGuest(null)}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>QR ticket — {qrGuest.name}</h2>
              <button
                className={styles.closeBtn}
                onClick={() => setQrGuest(null)}
              >
                ✕
              </button>
            </div>
            <div className={styles.qrBody}>
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${qrGuest.name}`}
                  className={styles.qrImage}
                />
              )}
              <p className={styles.qrName}>{qrGuest.name}</p>
              <p className={styles.qrSub}>
                Party of {qrGuest.party_size}
                {qrGuest.adult_count !== undefined &&
                  ` (${qrGuest.adult_count}A + ${qrGuest.child_count ?? 0}C)`}
              </p>
              <p className={styles.qrId}>{qrGuest.id}</p>
            </div>
            <div className={styles.modalFooter}>
              <button
                className={styles.btnSecondary}
                onClick={() => setQrGuest(null)}
              >
                Close
              </button>
              <button
                className={styles.btnPrimary}
                onClick={() => downloadQr(qrGuest)}
              >
                Download PNG
              </button>
            </div>
          </div>
        </div>
      )}

      <canvas ref={canvasRef} style={{ display: "none" }} />
    </div>
  );
}