import { api, ensureAdapters } from '../api.js';
import { store, setAuth, toast, go } from '../store.js';

/**
 * 登录 / 注册页（同一组件，按路由名区分模式）
 */
export default {
  data() {
    return {
      mode: store.route.name === 'register' ? 'register' : 'login',
      form: { email: '', username: '', password: '', invite_code: '' },
      loading: false,
      error: '',
    };
  },
  computed: {
    site() { return store.site; },
  },
  watch: {
    'store.route.name'(v) {
      this.mode = v === 'register' ? 'register' : 'login';
    },
  },
  methods: {
    async submit() {
      this.error = '';
      if (!this.form.email.trim() || !this.form.password) {
        this.error = '请输入邮箱与密码';
        return;
      }
      if (this.mode === 'register' && this.form.password.length < 6) {
        this.error = '密码至少 6 位';
        return;
      }
      this.loading = true;
      try {
        const path = this.mode === 'register' ? '/auth/register' : '/auth/login';
        const payload = this.mode === 'register'
          ? { email: this.form.email.trim(), username: this.form.username.trim(), password: this.form.password, invite_code: this.form.invite_code.trim() }
          : { email: this.form.email.trim(), password: this.form.password };
        const data = await api(path, { method: 'POST', body: payload });
        setAuth(data.token, data.user);
        ensureAdapters();
        toast(this.mode === 'register' ? `欢迎加入，${data.user.username}！` : `欢迎回来，${data.user.username}！`, 'success');
        go('dashboard');
      } catch (e) {
        this.error = e.message;
      } finally {
        this.loading = false;
      }
    },
  },
  template: `
    <div class="auth-wrap">
      <div class="auth-hero">
        <h1>🔥 {{ site.site_name }}</h1>
        <p>基于 Cloudflare Workers 的多协议云服务保活平台 —— 给 Upstash、Redis、SSH、任意 HTTP 服务续命，免费额度即可长期运行。</p>
        <div class="feature"><span class="ico">⚡</span><span><b>五类协议</b>：HTTP(S) / Upstash REST / TCP 拨测 / SSH 握手 / Redis RESP</span></div>
        <div class="feature"><span class="ico">⏱️</span><span><b>分钟级调度</b>：Cron 驱动，周期自由设定，失败自动告警</span></div>
        <div class="feature"><span class="ico">👥</span><span><b>多账号多任务</b>：独立用户空间，任务数量不限配置</span></div>
        <div class="feature"><span class="ico">📲</span><span><b>即时通知</b>：Telegram / Discord / Bark / Server酱 / Webhook / 邮件</span></div>
      </div>
      <div class="auth-panel">
        <div class="auth-card">
          <div class="card">
            <div class="card-pad">
              <h2>{{ mode === 'login' ? '登录账号' : '创建账号' }}</h2>
              <div class="sub">{{ mode === 'login' ? '使用邮箱与密码登录控制台' : '注册后即可创建保活任务' }}</div>
              <div class="announcement" v-if="site.announcement">📢 {{ site.announcement }}</div>
              <form @submit.prevent="submit">
                <div class="field">
                  <label>邮箱</label>
                  <input class="input" v-model="form.email" type="email" placeholder="you@example.com" autocomplete="email" />
                </div>
                <div class="field" v-if="mode === 'register'">
                  <label>昵称</label>
                  <input class="input" v-model="form.username" type="text" placeholder="可选，默认取邮箱前缀" autocomplete="username" />
                </div>
                <div class="field">
                  <label>密码</label>
                  <input class="input" v-model="form.password" type="password" :placeholder="mode === 'register' ? '至少 6 位' : '密码'" autocomplete="current-password" />
                </div>
                <div class="field" v-if="mode === 'register' && site.invite_required !== false">
                  <label>邀请码 <span class="muted small">（如站点开启了邀请制）</span></label>
                  <input class="input" v-model="form.invite_code" type="text" placeholder="选填" />
                </div>
                <div class="error-text" v-if="error">{{ error }}</div>
                <button class="btn btn-primary btn-block mt-16" type="submit" :disabled="loading">
                  {{ loading ? '请稍候…' : (mode === 'login' ? '登 录' : '注 册') }}
                </button>
              </form>
              <div class="auth-switch">
                <template v-if="mode === 'login'">
                  还没有账号？<a href="#/register">立即注册</a>
                </template>
                <template v-else>
                  已有账号？<a href="#/login">直接登录</a>
                </template>
              </div>
            </div>
          </div>
          <p class="faint small" style="text-align:center; margin-top:14px;">
            {{ site.site_name }} · 由 Cloudflare Workers 驱动
          </p>
        </div>
      </div>
    </div>`,
};
