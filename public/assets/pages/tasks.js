import { api } from '../api.js';
import { store, toast, go, fmtTime, fmtInterval, fmtCountdown, NOTIFY_ON_LABELS } from '../store.js';

function emptyForm() {
  return { name: '', type: 'http', interval_minutes: 60, notify_on: 'failure', enabled: true, config: {} };
}

/**
 * 任务管理：列表 + 动态协议表单编辑器
 */
export default {
  data() {
    return {
      loading: true,
      tasks: [],
      adapters: store.adapters || [],
      NOTIFY_ON_LABELS,
      search: '',
      typeFilter: '',
      // 编辑器
      showEditor: false,
      editingId: null,
      form: emptyForm(),
      saving: false,
      formError: '',
      // 执行中任务 id 集合
      runningIds: new Set(),
      now: Date.now(),
    };
  },
  computed: {
    currentAdapter() {
      return this.adapters.find((a) => a.type === this.form.type) || null;
    },
    filteredTasks() {
      return this.tasks.filter((t) => {
        if (this.search && !t.name.toLowerCase().includes(this.search.toLowerCase())) return false;
        if (this.typeFilter && t.type !== this.typeFilter) return false;
        return true;
      });
    },
  },
  async mounted() {
    try {
      if (!this.adapters.length) {
        const data = await api('/adapters');
        this.adapters = data.adapters;
        store.adapters = data.adapters;
      }
      await this.refresh();
    } catch (e) {
      toast(e.message, 'error');
    }
    this.clock = setInterval(() => { this.now = Date.now(); }, 15000);
  },
  unmounted() {
    clearInterval(this.clock);
  },
  methods: {
    fmtTime, fmtInterval,
    countdown(t) {
      if (!t.enabled) return '已停用';
      const diff = t.next_run_at - this.now;
      if (diff <= 0) return '即将执行';
      const m = Math.floor(diff / 60000);
      if (m < 1) return '1 分钟内';
      if (m < 60) return `${m} 分钟后`;
      const h = Math.floor(m / 60);
      if (h < 24) return `${h} 小时后`;
      return `${Math.floor(h / 24)} 天后`;
    },
    adapterMeta(type) {
      return this.adapters.find((a) => a.type === type) || { icon: '❓', name: type };
    },
    successRate(t) {
      const s = t.stats_24h;
      if (!s || !s.total) return null;
      return Math.round((s.ok / s.total) * 100);
    },
    async refresh() {
      try {
        const data = await api('/tasks');
        this.tasks = data.tasks;
      } finally {
        this.loading = false;
      }
    },
    openCreate() {
      this.editingId = null;
      this.form = emptyForm();
      this.applyDefaults();
      this.formError = '';
      this.showEditor = true;
    },
    openEdit(task) {
      this.editingId = task.id;
      const config = typeof task.config === 'string' ? JSON.parse(task.config || '{}') : (task.config || {});
      this.form = {
        name: task.name,
        type: task.type,
        interval_minutes: task.interval_minutes,
        notify_on: task.notify_on,
        enabled: !!task.enabled,
        config: { ...config },
      };
      this.formError = '';
      this.showEditor = true;
    },
    applyDefaults() {
      const cfg = {};
      for (const f of this.currentAdapter?.fields || []) {
        if (f.default !== undefined) cfg[f.key] = f.default;
      }
      this.form.config = cfg;
    },
    onTypeChange() {
      this.applyDefaults();
    },
    async save() {
      this.formError = '';
      if (!this.form.name.trim()) {
        this.formError = '请输入任务名称';
        return;
      }
      this.saving = true;
      try {
        const payload = {
          name: this.form.name.trim(),
          type: this.form.type,
          config: this.form.config,
          interval_minutes: Number(this.form.interval_minutes) || 60,
          notify_on: this.form.notify_on,
          enabled: this.form.enabled,
        };
        if (this.editingId) {
          await api(`/tasks/${this.editingId}`, { method: 'PUT', body: payload });
          toast('任务已更新', 'success');
        } else {
          await api('/tasks', { method: 'POST', body: payload });
          toast('任务已创建，稍后自动执行首轮', 'success');
        }
        this.showEditor = false;
        await this.refresh();
      } catch (e) {
        this.formError = e.message;
      } finally {
        this.saving = false;
      }
    },
    async toggleEnabled(task) {
      try {
        await api(`/tasks/${task.id}`, {
          method: 'PUT',
          body: { name: task.name, type: task.type, config: task.config, interval_minutes: task.interval_minutes, notify_on: task.notify_on, enabled: !task.enabled },
        });
        toast(task.enabled ? '任务已停用' : '任务已启用（即将执行）', 'success');
        await this.refresh();
      } catch (e) {
        toast(e.message, 'error');
      }
    },
    async runTask(task) {
      this.runningIds.add(task.id);
      try {
        const { result } = await api(`/tasks/${task.id}/run`, { method: 'POST' });
        toast(result.ok ? `✅ ${task.name}：${result.message}` : `❌ ${task.name}：${result.message}`, result.ok ? 'success' : 'error', 7000);
        await this.refresh();
      } catch (e) {
        toast(e.message, 'error');
      } finally {
        this.runningIds.delete(task.id);
      }
    },
    async removeTask(task) {
      if (!confirm(`确定删除任务「${task.name}」？其执行日志将一并删除。`)) return;
      try {
        await api(`/tasks/${task.id}`, { method: 'DELETE' });
        toast('任务已删除', 'success');
        await this.refresh();
      } catch (e) {
        toast(e.message, 'error');
      }
    },
    viewLogs(task) {
      go('logs');
      sessionStorage.setItem('keepflare_log_task', task.id);
    },
  },
  template: `
    <div class="toolbar">
      <input class="input" v-model="search" placeholder="🔍 搜索任务名称" style="width:220px;" />
      <select class="select" v-model="typeFilter" style="width:180px;">
        <option value="">全部类型</option>
        <option v-for="a in adapters" :key="a.type" :value="a.type">{{ a.icon }} {{ a.name }}</option>
      </select>
      <div class="toolbar-spacer"></div>
      <button class="btn btn-primary" @click="openCreate">＋ 新建任务</button>
    </div>

    <div class="loading" v-if="loading">加载中…</div>
    <div class="card" v-else-if="!filteredTasks.length">
      <empty-state icon="🛫" :title="tasks.length ? '没有匹配的任务' : '还没有保活任务'" :hint="tasks.length ? '试试调整筛选条件' : '选择协议类型，一分钟完成配置'">
        <button class="btn btn-primary btn-sm mt-16" v-if="!tasks.length" @click="openCreate">＋ 新建任务</button>
      </empty-state>
    </div>
    <div class="card table-wrap" v-else>
      <table class="table">
        <thead>
          <tr>
            <th>状态</th><th>任务</th><th>类型</th><th>间隔</th><th>24h 成功率</th><th>下次执行</th><th>最后结果</th><th style="text-align:right;">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="t in filteredTasks" :key="t.id">
            <td><status-badge :status="t.last_status" :running="!!t.enabled"></status-badge></td>
            <td>
              <div class="cell-main">{{ t.name }}</div>
              <div class="cell-sub">{{ NOTIFY_ON_LABELS[t.notify_on] || t.notify_on }}</div>
            </td>
            <td><span class="type-chip"><span class="ico">{{ adapterMeta(t.type).icon }}</span>{{ adapterMeta(t.type).name }}</span></td>
            <td class="nowrap">{{ fmtInterval(t.interval_minutes) }}</td>
            <td>
              <span v-if="successRate(t) === null" class="faint">—</span>
              <span v-else :class="successRate(t) >= 90 ? '' : 'small'" :style="successRate(t) < 90 ? 'color:var(--fail)' : ''">{{ successRate(t) }}%</span>
            </td>
            <td class="small muted nowrap">{{ countdown(t) }}</td>
            <td class="small muted" style="max-width:220px;">
              <div v-if="t.last_run_at">{{ fmtTime(t.last_run_at, true) }}</div>
              <div class="cell-sub" style="max-width:220px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">{{ t.last_message || '—' }}</div>
            </td>
            <td>
              <div class="actions">
                <button class="btn btn-sm" @click="runTask(t)" :disabled="!t.enabled || runningIds.has(t.id)">{{ runningIds.has(t.id) ? '执行中…' : '执行' }}</button>
                <button class="btn btn-sm btn-ghost" @click="openEdit(t)">编辑</button>
                <button class="btn btn-sm btn-ghost" @click="toggleEnabled(t)">{{ t.enabled ? '停用' : '启用' }}</button>
                <button class="btn btn-sm btn-ghost" @click="viewLogs(t)">日志</button>
                <button class="btn btn-sm btn-danger" @click="removeTask(t)">删除</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <modal :open="showEditor" :title="editingId ? '编辑任务' : '新建保活任务'" large @close="showEditor = false">
      <div class="field">
        <label>任务名称 <span class="req">*</span></label>
        <input class="input" v-model="form.name" placeholder="例如：Upstash 主库保活" />
      </div>
      <div class="field">
        <label>协议类型 <span class="req">*</span></label>
        <select class="select" v-model="form.type" :disabled="!!editingId" @change="onTypeChange">
          <option v-for="a in adapters" :key="a.type" :value="a.type">{{ a.icon }} {{ a.name }}</option>
        </select>
        <div class="help" v-if="currentAdapter">{{ currentAdapter.description }}</div>
      </div>

      <div class="grid-2">
        <div class="field">
          <label>执行间隔（分钟） <span class="req">*</span></label>
          <input class="input" v-model="form.interval_minutes" type="number" min="1" placeholder="60" />
          <div class="help">例如：15 = 每刻钟，720 = 每天，10080 = 每周</div>
        </div>
        <div class="field">
          <label>通知策略</label>
          <select class="select" v-model="form.notify_on">
            <option v-for="(label, key) in NOTIFY_ON_LABELS" :key="key" :value="key">{{ label }}</option>
          </select>
          <div class="help">失败告警在「通知」页绑定渠道后生效</div>
        </div>
      </div>

      <template v-if="currentAdapter">
        <div class="card-title" style="margin-top:6px;">⚙️ {{ currentAdapter.name }} 配置</div>
        <div class="field" v-for="f in currentAdapter.fields" :key="f.key">
          <label>{{ f.label }} <span class="req" v-if="f.required">*</span>
            <span v-if="f.type === 'switch'" class="switch" style="margin-left:8px; vertical-align:middle;">
              <input type="checkbox" v-model="form.config[f.key]" />
              <span class="track"></span>
            </span>
          </label>
          <select class="select" v-if="f.type === 'select'" v-model="form.config[f.key]">
            <option v-for="opt in f.options" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
          </select>
          <textarea class="textarea" v-else-if="f.type === 'textarea'" v-model="form.config[f.key]" :placeholder="f.placeholder"></textarea>
          <input class="input" v-else-if="f.type === 'number'" v-model="form.config[f.key]" type="number" :placeholder="String(f.default ?? '')" />
          <input class="input" v-else-if="f.type === 'password'" v-model="form.config[f.key]" type="password" :placeholder="f.placeholder" autocomplete="off" />
          <input class="input" v-else v-model="form.config[f.key]" type="text" :placeholder="f.placeholder" />
          <div class="help" v-if="f.help">{{ f.help }}</div>
        </div>
      </template>

      <div class="field" style="display:flex; align-items:center; gap:10px;">
        <label class="switch" style="margin:0;">
          <input type="checkbox" v-model="form.enabled" />
          <span class="track"></span>
        </label>
        <span>创建后立即启用（保存后数秒内执行首轮）</span>
      </div>

      <div class="error-text" v-if="formError">{{ formError }}</div>

      <template #foot>
        <button class="btn btn-ghost" @click="showEditor = false">取消</button>
        <button class="btn btn-primary" @click="save" :disabled="saving">{{ saving ? '保存中…' : '保存任务' }}</button>
      </template>
    </modal>`,
};
