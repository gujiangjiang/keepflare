import { api } from '../api.js';
import { store, toast, go, fmtTime, fmtInterval } from '../store.js';

/**
 * 管理员后台：用户管理 / 全站任务 / 系统设置
 */
export default {
  data() {
    return {
      tab: 'users',
      // 用户管理
      users: [],
      usersTotal: 0,
      search: '',
      usersLoading: false,
      // 任务管理
      tasks: [],
      tasksLoading: false,
      // 系统设置
      settings: { site_name: '', registration_enabled: true, invite_code: '', max_tasks_per_user: 20, min_interval_minutes: 1, announcement: '' },
      settingsSaving: false,
    };
  },
  async mounted() {
    await this.loadUsers();
    this.loadTasks();
    this.loadSettings();
  },
  methods: {
    fmtTime, fmtInterval,
    async loadUsers() {
      this.usersLoading = true;
      try {
        const params = new URLSearchParams({ limit: 100 });
        if (this.search) params.set('search', this.search);
        const data = await api('/admin/users?' + params.toString());
        this.users = data.users;
        this.usersTotal = data.total;
      } catch (e) {
        toast(e.message, 'error');
      } finally {
        this.usersLoading = false;
      }
    },
    async loadTasks() {
      this.tasksLoading = true;
      try {
        const data = await api('/admin/tasks');
        this.tasks = data.tasks;
      } catch (e) {
        toast(e.message, 'error');
      } finally {
        this.tasksLoading = false;
      }
    },
    async loadSettings() {
      try {
        const data = await api('/admin/settings');
        this.settings = data.settings;
      } catch (e) {
        toast(e.message, 'error');
      }
    },
    async saveSettings() {
      this.settingsSaving = true;
      try {
        await api('/admin/settings', { method: 'PUT', body: this.settings });
        toast('系统设置已保存', 'success');
        store.site.site_name = this.settings.site_name || 'KeepFlare';
        store.site.announcement = this.settings.announcement || '';
      } catch (e) {
        toast(e.message, 'error');
      } finally {
        this.settingsSaving = false;
      }
    },
    async patchUser(user, body) {
      try {
        await api(`/admin/users/${user.id}`, { method: 'PATCH', body });
        toast('操作成功', 'success');
        await this.loadUsers();
      } catch (e) {
        toast(e.message, 'error');
      }
    },
    toggleStatus(user) {
      const action = user.status === 1 ? '禁用' : '启用';
      if (!confirm(`确定${action}用户「${user.email}」？${user.status === 1 ? '其所有任务将被停用。' : ''}`)) return;
      this.patchUser(user, { status: user.status === 1 ? 0 : 1 });
    },
    toggleRole(user) {
      const action = user.role === 'admin' ? '降为普通用户' : '提升为管理员';
      if (!confirm(`确定将「${user.email}」${action}？`)) return;
      this.patchUser(user, { role: user.role === 'admin' ? 'user' : 'admin' });
    },
    async resetPassword(user) {
      const pw = prompt(`为「${user.email}」设置新密码（至少 6 位）：`);
      if (!pw) return;
      this.patchUser(user, { password: pw });
    },
    async removeUser(user) {
      if (!confirm(`⚠️ 确定删除用户「${user.email}」？其 ${user.task_count} 个任务与全部日志将被永久删除！`)) return;
      try {
        await api(`/admin/users/${user.id}`, { method: 'DELETE' });
        toast('用户已删除', 'success');
        await this.loadUsers();
      } catch (e) {
        toast(e.message, 'error');
      }
    },
    async removeTask(task) {
      if (!confirm(`确定删除任务「${task.name}」（属于 ${task.user_email}）？`)) return;
      try {
        await api(`/admin/tasks/${task.id}`, { method: 'DELETE' });
        toast('任务已删除', 'success');
        await this.loadTasks();
      } catch (e) {
        toast(e.message, 'error');
      }
    },
    adapterIcon(type) {
      return (store.adapters || []).find((a) => a.type === type)?.icon || '❓';
    },
  },
  template: `
    <div class="tabs">
      <button class="tab" :class="{active: tab === 'users'}" @click="tab = 'users'">👥 用户管理</button>
      <button class="tab" :class="{active: tab === 'tasks'}" @click="tab = 'tasks'">📋 全站任务</button>
      <button class="tab" :class="{active: tab === 'settings'}" @click="tab = 'settings'">⚙️ 系统设置</button>
    </div>

    <!-- 用户管理 -->
    <div v-if="tab === 'users'">
      <div class="toolbar">
        <input class="input" v-model="search" placeholder="🔍 搜索邮箱 / 昵称" style="width:240px;" @keyup.enter="loadUsers" />
        <button class="btn" @click="loadUsers">搜索</button>
        <div class="toolbar-spacer"></div>
        <span class="small muted">共 {{ usersTotal }} 个用户</span>
      </div>
      <div class="loading" v-if="usersLoading">加载中…</div>
      <div class="card table-wrap" v-else>
        <table class="table">
          <thead><tr><th>用户</th><th>角色</th><th>状态</th><th>任务数</th><th>注册时间</th><th>最近登录</th><th style="text-align:right;">操作</th></tr></thead>
          <tbody>
            <tr v-for="u in users" :key="u.id">
              <td>
                <div class="cell-main">{{ u.username || '—' }}</div>
                <div class="cell-sub">{{ u.email }}</div>
              </td>
              <td><span class="badge" :class="u.role === 'admin' ? 'brand' : 'muted'">{{ u.role === 'admin' ? '管理员' : '用户' }}</span></td>
              <td><span class="badge" :class="u.status === 1 ? 'ok' : 'fail'">{{ u.status === 1 ? '正常' : '已禁用' }}</span></td>
              <td>{{ u.task_count }}</td>
              <td class="small muted nowrap">{{ fmtTime(u.created_at) }}</td>
              <td class="small muted nowrap">{{ fmtTime(u.last_login_at) }}</td>
              <td>
                <div class="actions">
                  <button class="btn btn-sm btn-ghost" @click="toggleStatus(u)">{{ u.status === 1 ? '禁用' : '启用' }}</button>
                  <button class="btn btn-sm btn-ghost" @click="toggleRole(u)">{{ u.role === 'admin' ? '降级' : '升管理员' }}</button>
                  <button class="btn btn-sm btn-ghost" @click="resetPassword(u)">重置密码</button>
                  <button class="btn btn-sm btn-danger" @click="removeUser(u)">删除</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 全站任务 -->
    <div v-else-if="tab === 'tasks'">
      <div class="loading" v-if="tasksLoading">加载中…</div>
      <div class="card table-wrap" v-else>
        <table class="table">
          <thead><tr><th>状态</th><th>任务</th><th>所属用户</th><th>类型</th><th>间隔</th><th>最后执行</th><th style="text-align:right;">操作</th></tr></thead>
          <tbody>
            <tr v-for="t in tasks" :key="t.id">
              <td><status-badge :status="t.last_status" :running="!!t.enabled"></status-badge></td>
              <td><div class="cell-main">{{ t.name }}</div></td>
              <td class="small muted">{{ t.user_email || '已注销' }}</td>
              <td><span class="type-chip"><span class="ico">{{ adapterIcon(t.type) }}</span>{{ t.type }}</span></td>
              <td class="nowrap">{{ fmtInterval(t.interval_minutes) }}</td>
              <td class="small muted nowrap">{{ t.last_run_at ? fmtTime(t.last_run_at, true) : '—' }}</td>
              <td>
                <div class="actions">
                  <button class="btn btn-sm btn-danger" @click="removeTask(t)">删除</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 系统设置 -->
    <div v-else class="card card-pad" style="max-width:640px;">
      <div class="field">
        <label>站点名称</label>
        <input class="input" v-model="settings.site_name" />
      </div>
      <div class="field">
        <label>开放注册</label>
        <div style="display:flex; align-items:center; gap:10px;">
          <label class="switch"><input type="checkbox" v-model="settings.registration_enabled" /><span class="track"></span></label>
          <span class="small muted">关闭后新用户无法注册</span>
        </div>
      </div>
      <div class="field">
        <label>邀请码</label>
        <input class="input" v-model="settings.invite_code" placeholder="留空表示不需要邀请码" />
        <div class="help">设置后注册必须填写正确的邀请码</div>
      </div>
      <div class="grid-2">
        <div class="field">
          <label>每用户任务上限</label>
          <input class="input" v-model="settings.max_tasks_per_user" type="number" min="1" />
        </div>
        <div class="field">
          <label>最小执行间隔（分钟）</label>
          <input class="input" v-model="settings.min_interval_minutes" type="number" min="1" />
        </div>
      </div>
      <div class="field">
        <label>登录页公告</label>
        <textarea class="textarea" v-model="settings.announcement" placeholder="将展示在登录 / 注册页顶部（留空不显示）" style="min-height:90px;"></textarea>
      </div>
      <button class="btn btn-primary" @click="saveSettings" :disabled="settingsSaving">{{ settingsSaving ? '保存中…' : '保存设置' }}</button>
    </div>`,
};
