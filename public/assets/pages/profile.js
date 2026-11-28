import { api } from '../api.js';
import { store, toast, clearAuth, go, fmtTime } from '../store.js';

/**
 * 个人资料：账号信息 + 修改密码
 */
export default {
  data() {
    return { form: { old_password: '', new_password: '', confirm: '' }, saving: false, error: '' };
  },
  computed: {
    user() { return store.user || {}; },
  },
  methods: {
    fmtTime,
    async changePassword() {
      this.error = '';
      if (this.form.new_password.length < 6) {
        this.error = '新密码至少 6 位';
        return;
      }
      if (this.form.new_password !== this.form.confirm) {
        this.error = '两次输入的新密码不一致';
        return;
      }
      this.saving = true;
      try {
        await api('/auth/me/password', { method: 'POST', body: { old_password: this.form.old_password, new_password: this.form.new_password } });
        toast('密码已更新，请重新登录', 'success');
        setTimeout(() => {
          clearAuth();
          go('login');
        }, 1200);
      } catch (e) {
        this.error = e.message;
      } finally {
        this.saving = false;
      }
    },
    logout() {
      clearAuth();
      go('login');
    },
  },
  template: `
    <div class="grid-2">
      <div class="card card-pad">
        <div class="card-title">👤 账号信息</div>
        <table class="table">
          <tbody>
            <tr><td class="muted">昵称</td><td class="cell-main">{{ user.username || '—' }}</td></tr>
            <tr><td class="muted">邮箱</td><td>{{ user.email }}</td></tr>
            <tr><td class="muted">角色</td><td><span class="badge" :class="user.role === 'admin' ? 'brand' : 'muted'">{{ user.role === 'admin' ? '管理员' : '普通用户' }}</span></td></tr>
            <tr><td class="muted">注册时间</td><td>{{ fmtTime(user.created_at) }}</td></tr>
            <tr><td class="muted">最近登录</td><td>{{ fmtTime(user.last_login_at) }}</td></tr>
          </tbody>
        </table>
        <button class="btn btn-danger mt-16" @click="logout">退出登录</button>
      </div>

      <div class="card card-pad">
        <div class="card-title">🔑 修改密码</div>
        <div class="field">
          <label>当前密码 <span class="req">*</span></label>
          <input class="input" v-model="form.old_password" type="password" autocomplete="current-password" />
        </div>
        <div class="field">
          <label>新密码 <span class="req">*</span></label>
          <input class="input" v-model="form.new_password" type="password" placeholder="至少 6 位" autocomplete="new-password" />
        </div>
        <div class="field">
          <label>确认新密码 <span class="req">*</span></label>
          <input class="input" v-model="form.confirm" type="password" autocomplete="new-password" />
        </div>
        <div class="error-text" v-if="error">{{ error }}</div>
        <button class="btn btn-primary mt-16" @click="changePassword" :disabled="saving">{{ saving ? '保存中…' : '更新密码' }}</button>
        <div class="help mt-16">修改成功后将自动退出，需要使用新密码重新登录。</div>
      </div>
    </div>`,
};
