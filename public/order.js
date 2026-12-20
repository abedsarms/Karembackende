(() => {
  const $ = (id) => document.getElementById(id);
  const token = location.pathname.split('/').pop();
  async function load() {
    try {
      const r = await fetch('/api/order/' + encodeURIComponent(token), { cache: 'no-store' });
      if (!r.ok) throw new Error('x');
      const d = await r.json();
      $('channel').textContent = d.channel;
      $('done').textContent = d.done; $('target').textContent = d.target || '∞';
      const pct = d.target ? Math.min(100, Math.floor((d.done / d.target) * 100)) : 0;
      $('fill').style.width = pct + '%'; $('pct').textContent = pct + '%';
      $('left').textContent = d.target ? (Math.max(0, d.target - d.done) + ' left') : '';
      const s = $('status');
      if (d.complete) { s.className = 'status ok'; s.textContent = '✅ سفارش کامل شد / Completed'; }
      else if (d.active) { s.className = 'status run'; s.textContent = '🟡 در حال انجام / In progress'; }
      else { s.className = 'status off'; s.textContent = '⏸ متوقف / Paused'; }
      const sy = $('stay'); sy.textContent = '';
      if (d.stayDays > 0) sy.textContent = d.stayFinal ? `🏁 ماندگاری ${d.stayDays} روزه کامل شد / ${d.stayDays}-day retention completed` : d.stayEndsAt ? `🕒 بررسی ماندگاری ${d.stayDays} روزه تا ${new Date(d.stayEndsAt).toLocaleDateString()} / Retention check until ${new Date(d.stayEndsAt).toLocaleDateString()}` : `🕒 فقط اعضای ماندگار (${d.stayDays} روز) شمرده می‌شوند / Only members who stay ${d.stayDays} days are counted`;
      $('upd').textContent = new Date(d.at).toLocaleString();
      $('card').hidden = false; $('err').hidden = true;
    } catch { $('card').hidden = true; $('err').hidden = false; }
  }
  load(); setInterval(load, 30000);
})();
