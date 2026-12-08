import { useCallback, useEffect, useState } from 'react';
import { X, Send, CheckCircle2, LifeBuoy, RefreshCw } from 'lucide-react';
import { useAuthStore } from '@renderer/stores/authStore';

const SB_URL = 'https://qgjlslimzuwhltuyjdya.supabase.co';
const SB_ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFnamxzbGltenV3aGx0dXlqZHlhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1NDA4MTIsImV4cCI6MjExMjExNjgxMn0.zVnLzWKm2X4NSzv7QIUgPq5Yy2hXZCh4Novgv5q5_L4';

interface ComplaintModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface MyComplaintRow {
  id: string;
  category: string;
  subject: string;
  description: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  created_at: string;
}

export function ComplaintModal({ isOpen, onClose }: ComplaintModalProps): React.JSX.Element | null {
  const { currentUser } = useAuthStore();
  const [tab, setTab] = useState<'submit' | 'track'>('submit');
  const [category, setCategory] = useState('Technical Issue');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [myComplaints, setMyComplaints] = useState<MyComplaintRow[]>([]);
  const [loadingTrack, setLoadingTrack] = useState(false);

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const loadMyComplaints = useCallback(async (): Promise<void> => {
    setLoadingTrack(true);
    try {
      const savedOrgId = localStorage.getItem('martpos_desktop_org_id') || '';
      const filterParam = uuidRegex.test(savedOrgId)
        ? `org_id=eq.${encodeURIComponent(savedOrgId)}`
        : contactEmail.trim()
          ? `reporter_email=ilike.${encodeURIComponent(contactEmail.trim())}`
          : '';
      if (!filterParam) {
        setMyComplaints([]);
        return;
      }
      const res = await fetch(
        `${SB_URL}/rest/v1/complaints?select=id,category,subject,description,status,created_at&${filterParam}&order=created_at.desc&limit=25`,
        { headers: { apikey: SB_ANON, Authorization: `Bearer ${SB_ANON}` } },
      );
      if (res.ok) {
        const rows = (await res.json()) as MyComplaintRow[];
        setMyComplaints(rows);
      }
    } catch {
      // Offline
    } finally {
      setLoadingTrack(false);
    }
  }, [contactEmail]);

  useEffect(() => {
    if (isOpen && tab === 'track') {
      void loadMyComplaints();
    }
  }, [isOpen, tab, loadMyComplaints]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (!subject.trim() || !description.trim() || !contactEmail.trim()) {
      setError('Subject, complaint details, and contact email are required.');
      return;
    }

    setSubmitting(true);
    try {
      const savedOrgId = localStorage.getItem('martpos_desktop_org_id') || '';
      const orgId = uuidRegex.test(savedOrgId) ? savedOrgId : null;
      const orgName = localStorage.getItem('martpos_desktop_store_name') || 'Desktop Organization';
      const reporterName = currentUser?.full_name || currentUser?.username || 'Desktop User';

      const headers = {
        apikey: SB_ANON,
        Authorization: `Bearer ${SB_ANON}`,
        'Content-Type': 'application/json',
      };

      const res = await fetch(`${SB_URL}/rest/v1/complaints`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          org_id: orgId,
          org_name: orgName,
          reporter_name: reporterName,
          reporter_email: contactEmail.trim().toLowerCase(),
          reporter_role: currentUser?.role || 'user',
          category,
          subject: subject.trim(),
          description: description.trim(),
          status: 'OPEN',
        }),
      });
      if (!res.ok) {
        throw new Error('Could not reach Zenthropic Support server. Please check your internet connection.');
      }

      void fetch(`${SB_URL}/rest/v1/audit_logs`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          org_id: orgId,
          org_name: orgName,
          actor: contactEmail.trim().toLowerCase(),
          actor_role: currentUser?.role || 'user',
          action: 'COMPLAINT_SUBMITTED',
          details: `[${category}] ${subject.trim()}`,
          client_type: 'desktop',
        }),
      }).catch(() => {});

      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit complaint.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = (): void => {
    setSubmitted(false);
    setSubject('');
    setDescription('');
    setError(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-600">
              <LifeBuoy className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black">Support & Complaints Desk</h2>
              <p className="text-xs text-slate-500">Direct Zenthropic Technologies Support Desk</p>
            </div>
          </div>
          <button type="button" onClick={handleClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-2 mb-4 border-b border-slate-200 dark:border-slate-800 pb-2 text-xs font-bold">
          <button
            type="button"
            onClick={() => setTab('submit')}
            className={`px-3 py-1.5 rounded-lg ${tab === 'submit' ? 'bg-amber-500 text-slate-950' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
          >
            Submit Complaint
          </button>
          <button
            type="button"
            onClick={() => setTab('track')}
            className={`px-3 py-1.5 rounded-lg ${tab === 'track' ? 'bg-amber-500 text-slate-950' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
          >
            Track My Complaints
          </button>
        </div>

        {tab === 'track' ? (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Live status of your submitted support tickets</span>
              <button
                type="button"
                onClick={() => void loadMyComplaints()}
                className="inline-flex items-center gap-1 text-amber-600 font-bold hover:underline"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingTrack ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto space-y-2">
              {myComplaints.length === 0 ? (
                <div className="py-8 text-center text-slate-500 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
                  No complaints found for your organization yet.
                </div>
              ) : (
                myComplaints.map((c) => (
                  <div key={c.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">{c.subject}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${c.status === 'RESOLVED' ? 'bg-emerald-500/15 text-emerald-700' : c.status === 'IN_PROGRESS' ? 'bg-amber-500/15 text-amber-700' : 'bg-rose-500/15 text-rose-700'}`}>
                        {c.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">{c.description}</p>
                    <div className="text-[10px] text-slate-400">
                      {c.category} · {new Date(c.created_at).toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : submitted ? (
          <div className="p-5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-3 text-center">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <h3 className="text-sm font-black text-emerald-700 dark:text-emerald-300">
              Complaint Successfully Registered!
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Your complaint has been successfully registered. Our support team will contact you at <strong>{contactEmail}</strong> within <strong>24 to 48 hours</strong>.
            </p>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSubmitted(false);
                  setTab('track');
                }}
                className="px-4 py-2 rounded-xl border border-emerald-600/30 text-emerald-700 dark:text-emerald-300 font-bold text-xs"
              >
                Track Status
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 text-xs">
            {error && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 font-medium">
                {error}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1">Category *</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Technical Issue">Technical Issue</option>
                  <option value="Billing / License">Billing / License</option>
                  <option value="POS / Hardware">POS / Hardware</option>
                  <option value="Feature Request">Feature Request</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Your Contact Email *</label>
                <input
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="you@store.com"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div>
              <label className="block font-bold mb-1">Subject *</label>
              <input
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief summary of the issue..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Complaint Details *</label>
              <textarea
                required
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what happened in detail..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={handleClose} className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold">
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Submitting...' : 'Submit Complaint'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
