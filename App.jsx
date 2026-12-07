import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  Award, LogOut, Plus, RefreshCw, ShieldCheck, UserRound,
  Scissors, Sparkles, Phone, Lock, History, Search, AlertCircle
} from 'lucide-react';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

const rewardInfo = {
  minimal_free: { title: 'تتوی مینیمال رایگان', threshold: 3 },
  discount_50: { title: '۵۰٪ تخفیف', threshold: 5 },
  discount_70: { title: '۷۰٪ تخفیف', threshold: 7 }
};

function rewardFor(count) {
  if (count >= 7) return 'discount_70';
  if (count >= 5) return 'discount_50';
  if (count >= 3) return 'minimal_free';
  return null;
}

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [mode, setMode] = useState('login');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [customers, setCustomers] = useState([]);
  const [history, setHistory] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedReward, setSelectedReward] = useState({});

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session) loadProfile(data.session.user.id);
      else setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (next) loadProfile(next.user.id);
      else { setProfile(null); setCustomers([]); setHistory([]); setLoading(false); }
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  async function loadProfile(userId) {
    setLoading(true); setError('');
    const { data, error: e } = await supabase.from('profiles')
      .select('id, phone, role, tattoo_count, created_at')
      .eq('id', userId).single();
    if (e) setError('پروفایل پیدا نشد. یک‌بار خارج شو و دوباره وارد شو. ' + e.message);
    else setProfile(data);
    setLoading(false);
  }

  useEffect(() => {
    if (profile?.role === 'admin') loadAdminData();
    if (profile && profile.role !== 'admin') loadCustomerHistory(profile.id);
  }, [profile?.id, profile?.role]);

  async function loadAdminData() {
    const [{ data: people, error: pErr }, { data: events, error: hErr }] = await Promise.all([
      supabase.from('profiles').select('id, phone, role, tattoo_count, created_at')
        .eq('role', 'customer').order('created_at', { ascending: false }),
      supabase.from('tattoo_events').select('id, customer_id, notes, created_at')
        .order('created_at', { ascending: false }).limit(50)
    ]);
    if (pErr) setError(pErr.message);
    else setCustomers(people || []);
    if (!hErr) setHistory(events || []);
  }

  async function loadCustomerHistory(id) {
    const { data, error: e } = await supabase.from('tattoo_events')
      .select('id, notes, created_at').eq('customer_id', id)
      .order('created_at', { ascending: false }).limit(30);
    if (e) setError(e.message);
    else setHistory(data || []);
  }

  async function authenticate(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    const normalizedPhone = phone.trim().replace(/\s+/g, '');
    const isEmail = normalizedPhone.includes('@');
    const result = mode === 'login'
      ? (isEmail
          ? await supabase.auth.signInWithPassword({ email: normalizedPhone, password })
          : await supabase.auth.signInWithPassword({ phone: normalizedPhone, password }))
      : await supabase.auth.signUp({ phone: normalizedPhone, password });
    setBusy(false);
    if (result.error) setError(result.error.message);
    else if (mode === 'signup' && !result.data.session) {
      setMessage('حساب ثبت شد. اگر تأیید پیامکی در Supabase فعال باشد، کد تأیید برای شماره ارسال می‌شود.');
    } else setMessage(mode === 'signup' ? 'حساب ساخته شد.' : 'خوش آمدی!');
  }

  async function logout() {
    await supabase.auth.signOut();
    setProfile(null); setSession(null);
  }

  async function addTattoo(customerId) {
    setBusy(true); setError(''); setMessage('');
    const { error: e } = await supabase.rpc('add_tattoo', {
      p_customer_id: customerId,
      p_notes: 'ثبت‌شده توسط مدیر'
    });
    setBusy(false);
    if (e) setError(e.message);
    else { setMessage('تتو با موفقیت ثبت شد.'); await loadAdminData(); }
  }

  async function redeem(customer) {
    const type = selectedReward[customer.id] || rewardFor(customer.tattoo_count);
    if (!type) { setError('این مشتری هنوز به حد نصاب جایزه نرسیده است.'); return; }
    const ok = window.confirm(`ثبت مصرف جایزه «${rewardInfo[type].title}» و صفر شدن شمارش تتوها؟`);
    if (!ok) return;
    setBusy(true); setError(''); setMessage('');
    const { error: e } = await supabase.rpc('redeem_reward', {
      p_customer_id: customer.id,
      p_reward_type: type
    });
    setBusy(false);
    if (e) setError(e.message);
    else { setMessage('جایزه مصرف شد و شمارش مشتری از صفر شروع شد.'); await loadAdminData(); }
  }

  const filteredCustomers = useMemo(() => customers.filter(c =>
    (c.phone || '').toLowerCase().includes(search.toLowerCase())
  ), [customers, search]);

  if (!supabase) return <SetupScreen />;
  if (loading) return <div className="loading-screen"><div className="logo-mark">S</div><p>در حال آماده‌سازی...</p></div>;
  if (!session) return <AuthScreen {...{ mode, setMode, phone, setPhone, password, setPassword, authenticate, busy, error, message }} />;

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#"><span className="brand-mark">S</span><span>SOBHAN<span className="red">.INK</span><small>LOYALTY CLUB</small></span></a>
        <div className="top-actions">
          <span className="role-pill">{profile?.role === 'admin' ? <ShieldCheck size={15}/> : <UserRound size={15}/>} {profile?.role === 'admin' ? 'مدیریت' : 'باشگاه مشتریان'}</span>
          <button className="icon-btn" onClick={logout} title="خروج"><LogOut size={18}/></button>
        </div>
      </header>

      {error && <div className="notice error"><AlertCircle size={17}/>{error}</div>}
      {message && <div className="notice success">{message}</div>}

      {profile?.role === 'admin' ? (
        <AdminPanel {...{ customers: filteredCustomers, allCustomers: customers, history, search, setSearch, addTattoo, redeem, selectedReward, setSelectedReward, busy, reload: loadAdminData }} />
      ) : (
        <CustomerPanel profile={profile} history={history} />
      )}
      <footer>© {new Date().getFullYear()} SOBHAN.INK · Tattoo Loyalty Club</footer>
    </main>
  );
}

function SetupScreen() {
  return <main className="auth-wrap"><div className="auth-card">
    <div className="logo-mark large">S</div><p className="eyebrow">SOBHAN.INK</p>
    <h1>اتصال سایت باقی مانده</h1>
    <p className="muted">برای اتصال سایت، فایل <code>.env</code> را با آدرس پروژه و کلید عمومی Supabase تنظیم کنید.</p>
    <div className="setup-note">کلید <b>anon / publishable</b> قابل استفاده در مرورگر است؛ هرگز کلید <b>service_role / secret</b> را اینجا قرار ندهید.</div>
  </div></main>;
}

function AuthScreen({ mode, setMode, phone, setPhone, password, setPassword, authenticate, busy, error, message }) {
  return <main className="auth-wrap">
    <section className="auth-card">
      <div className="logo-mark large">S</div>
      <p className="eyebrow">TATTOO LOYALTY CLUB</p>
      <h1>خوش اومدی به <span className="red">SOBHAN.INK</span></h1>
      <p className="muted">ورود به باشگاه مشتریان</p>
      <form onSubmit={authenticate} className="auth-form">
        <label><span>شماره موبایل (برای مدیر: ایمیل)</span><div className="field"><Phone size={18}/><input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="09xxxxxxxxx یا ایمیل مدیر" autoComplete="username" required /></div></label>
        <label><span>رمز عبور</span><div className="field"><Lock size={18}/><input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="رمز عبور" autoComplete={mode==='login'?'current-password':'new-password'} required minLength={6}/></div></label>
        {error && <p className="inline-error">{error}</p>}
        {message && <p className="inline-success">{message}</p>}
        <button className="primary-btn" disabled={busy}>{busy ? 'لطفاً صبر کن...' : mode==='login' ? 'ورود به حساب' : 'ساخت حساب مشتری'}</button>
      </form>
      <button className="text-btn" onClick={()=>setMode(mode==='login'?'signup':'login')}>
        {mode==='login' ? 'حساب نداری؟ ثبت‌نام مشتری' : 'قبلاً حساب ساختی؟ ورود'}
      </button>
      <p className="tiny muted">اطلاعات هر مشتری فقط برای خودش و مدیر قابل مشاهده است.</p>
    </section>
  </main>;
}

function RewardProgress({ count }) {
  const next = count < 3 ? 3 : count < 5 ? 5 : count < 7 ? 7 : 7;
  const reward = rewardFor(count);
  return <section className="panel reward-panel">
    <div className="section-heading"><div><p className="eyebrow">YOUR REWARDS</p><h2>مسیر دریافت جایزه</h2></div><Award className="heading-icon"/></div>
    <div className="progress-track"><div className="progress-fill" style={{width:`${Math.min(100, count/7*100)}%`}}/></div>
    <div className="progress-label"><b>{count} تتو ثبت‌شده</b><span>{count >= 7 ? 'به بالاترین جایزه رسیدی' : `${Math.max(0,next-count)} تتو تا مرحله بعد`}</span></div>
    <div className="reward-steps">
      {Object.entries(rewardInfo).map(([key, r]) => <div className={`reward-step ${count>=r.threshold?'unlocked':''}`} key={key}>
        <span className="step-number">{r.threshold}</span><div><b>{r.title}</b><small>{count>=r.threshold?'فعال شده':'قفل'}</small></div>
      </div>)}
    </div>
    {reward && <div className="active-reward"><Sparkles size={18}/><span>جایزه قابل دریافت: <b>{rewardInfo[reward].title}</b></span></div>}
    <p className="tiny muted">پس از استفاده از هر جایزه، شمارش تتوها از صفر شروع می‌شود.</p>
  </section>;
}

function CustomerPanel({ profile, history }) {
  return <div className="content">
    <section className="hero">
      <div><p className="eyebrow">MEMBER AREA</p><h1>سلام، خوش اومدی<span className="red">.</span></h1><p>هر تتو، یک قدم نزدیک‌تر به جایزه بعدی.</p></div>
      <div className="hero-stamp"><Scissors size={30}/><span>INK<br/>YOUR<br/>STORY</span></div>
    </section>
    <div className="stats-grid">
      <div className="stat-card"><span>تعداد تتوهای ثبت‌شده</span><strong>{profile?.tattoo_count ?? 0}</strong><small>از شروع دوره فعلی</small></div>
      <div className="stat-card accent"><span>وضعیت عضویت</span><strong>فعال</strong><small>باشگاه مشتریان SOBHAN.INK</small></div>
    </div>
    <RewardProgress count={profile?.tattoo_count ?? 0}/>
    <HistoryPanel history={history}/>
  </div>;
}

function AdminPanel({ customers, allCustomers, history, search, setSearch, addTattoo, redeem, selectedReward, setSelectedReward, busy, reload }) {
  return <div className="content">
    <section className="hero admin-hero">
      <div><p className="eyebrow">ADMIN DASHBOARD</p><h1>پنل مدیریت<span className="red">.</span></h1><p>مدیریت مشتری‌ها، ثبت تتو و کنترل جوایز</p></div>
      <div className="hero-stamp"><ShieldCheck size={30}/><span>ADMIN<br/>ACCESS</span></div>
    </section>
    <div className="stats-grid">
      <div className="stat-card"><span>کل مشتری‌ها</span><strong>{allCustomers.length}</strong><small>حساب‌های ثبت‌شده</small></div>
      <div className="stat-card accent"><span>سوابق اخیر</span><strong>{history.length}</strong><small>آخرین رویدادهای ثبت‌شده</small></div>
    </div>
    <section className="panel">
      <div className="section-heading"><div><p className="eyebrow">CUSTOMERS</p><h2>مدیریت مشتری‌ها</h2></div><button className="icon-btn" onClick={reload} title="بروزرسانی"><RefreshCw size={17}/></button></div>
      <div className="search-field"><Search size={18}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="جستجو با شماره موبایل"/></div>
      {customers.length===0 ? <div className="empty">هنوز مشتری‌ای ثبت نشده است.</div> :
        <div className="customer-list">{customers.map(c => {
          const reward = rewardFor(c.tattoo_count);
          return <article className="customer-row" key={c.id}>
            <div className="customer-info"><div className="avatar"><UserRound size={18}/></div><div><b>{c.phone || 'بدون شماره'}</b><small>{c.tattoo_count} تتو · {reward ? rewardInfo[reward].title : 'در حال جمع‌آوری امتیاز'}</small></div></div>
            <div className="customer-actions">
              <button className="small-btn" disabled={busy} onClick={()=>addTattoo(c.id)}><Plus size={15}/> ثبت تتو</button>
              <select aria-label="انتخاب جایزه" value={selectedReward[c.id] || reward || ''} onChange={e=>setSelectedReward(s=>({...s,[c.id]:e.target.value}))}>
                <option value="">جایزه</option>
                {Object.entries(rewardInfo).filter(([key,r])=>c.tattoo_count>=r.threshold).map(([key,r])=><option key={key} value={key}>{r.title}</option>)}
              </select>
              <button className="redeem-btn" disabled={busy || !reward} onClick={()=>redeem(c)}>مصرف جایزه</button>
            </div>
          </article>;
        })}</div>
      }
    </section>
    <HistoryPanel history={history} admin/>
  </div>;
}

function HistoryPanel({ history, admin=false }) {
  return <section className="panel history-panel">
    <div className="section-heading"><div><p className="eyebrow">ACTIVITY</p><h2>سوابق تتو</h2></div><History className="heading-icon"/></div>
    {history.length===0 ? <div className="empty">هنوز سابقه‌ای ثبت نشده است.</div> :
      <div className="history-list">{history.map(item=><div className="history-row" key={item.id}>
        <span className="history-dot"><Scissors size={14}/></span><div><b>{admin ? (item.customer_id || '').slice(0,8)+'…' : 'ثبت تتو'}</b><small>{item.notes || 'تتو ثبت شد'}</small></div>
        <time>{new Date(item.created_at).toLocaleDateString('fa-IR')}</time>
      </div>)}</div>}
  </section>;
}

export default App;
