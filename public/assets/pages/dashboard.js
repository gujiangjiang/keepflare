import { api, ensureAdapters } from '../api.js';
import { store, toast, fmtTime, fmtInterval, fmtCountdown, NOTIFY_ON_LABELS } from '../store.js';

/**
 * 仪表盘：统计总览 + 异常任务 + 最近执行
 */
export default {
  data() {
    return { loading: true, stats: null, tasks: [], recentLogs: [], NOTIFY_ON_LABELS };
  },
  async mounted() {
    await ensureAdapters();
    this.adapters = store.adapters;
    await this.refresh();
    this.timer = setInterval(() => this.refresh(true), 30000);
  },
  unmounted() {
    clearInterval(this.timer);
  },
  methods: {
    fmtTime, fmtInterval, fmtCountdown,
    adapterMeta(type) {
      return (store.adapters || []).find((a) => a.type === type) || { icon: '❓', name: type };
    },
    async refresh(silent) {
      if (!silent) this.loading = true;
      try {
        const [stats, tasksData, logsData] = await Promise.all([
          api('/stats'),
          api('/tasks'),
          api('/logs?limit=8'),
        ]);
        this.stats = stats;
        this.tasks = tasksData.tasks;
        this.recentLogs = logsData.logs;
      } catch (e) {
        if (!silent) toast(e.message, 'error');
      } finally {
        this.loading = false;
      }
    },
    async runTask(task) {
      try {
        const { result } = await api(`/tasks/${task.id}/run`, { method: 'POST' });
        toast(result.ok ? `✅ ${task.name}：${result.message}` : `❌ ${task.name}：${result.message}`, result.ok ? 'success' : 'error', 6000);
        this.refresh(true);
      } catch (e) {
        toast(e.message, 'error');
      }
    },
  },
  template: `
    <loading v-if="loading"></loading>
    <template v-else>
      <div class="stat-grid">
        <stat-card icon="📋" label="任务总数" :value="stats.total_tasks" :sub="'启用 ' + stats.enabled_tasks + ' · 停用 ' + stats.disabled_tasks"></stat-card>
        <stat-card icon="🔴" label="异常任务" :value="stats.failing_tasks" tone="fail" sub="最近一次执行失败"></stat-card>
        <stat-card icon="⚡" label="24h 执行次数" :value="stats.runs_24h" tone="warn"></stat-card>
        <stat-card icon="🎯" label="24h 成功率" :value="stats.success_rate_24h === null ? '—' : stats.success_rate_24h + '%'" tone="ok"></stat-card>
      </div>

      <div class="grid-2">
        <div class="card card-pad">
          <div class="card-title">⚠️ 需要关注</div>
          <empty-state v-if="!tasks.length" icon="🛫" title="还没有保活任务" hint="创建第一个保活任务，让免费资源永不离线">
            <button class="btn btn-primary btn-sm mt-16" @click="$root.go('tasks')">＋ 新建任务</button>
          </empty-state>
          <empty-state v-else-if="!tasks.some(t => t.last_status === 'fail')" icon="🌿" title="一切正常" hint="所有任务最近一次执行均成功"></empty-state>
          <div class="table-wrap" v-else>
            <table class="table">
              <thead><tr><th>任务</th><th>错误信息</th><th></th></tr></thead>
              <tbody>
                <tr v-for="t in tasks.filter(t => t.last_status === 'fail')" :key="t.id">
                  <td>
                    <div class="cell-main">{{ t.name }}</div>
                    <div class="cell-sub"><span class="type-chip"><span class="ico">{{ adapterMeta(t.type).icon }}</span>{{ adapterMeta(t.type).name }}</span></div>
                  </td>
                  <td class="small muted" style="max-width:280px;">{{ t.last_message || '—' }}</td>
                  <td><button class="btn btn-sm" @click="runTask(t)">立即执行</button></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="card card-pad">
          <div class="card-title">🕘 最近执行</div>
          <empty-state v-if="!recentLogs.length" icon="📭" title="暂无执行记录"></empty-state>
          <div class="table-wrap" v-else>
            <table class="table">
              <thead><tr><th>任务</th><th>状态</th><th>耗时</th><th>时间</th></tr></thead>
              <tbody>
                <tr v-for="l in recentLogs" :key="l.id">
                  <td class="cell-main">{{ l.task_name || '已删除任务' }}</td>
                  <td><status-badge :status="l.status"></status-badge></td>
                  <td class="mono">{{ l.latency_ms != null ? l.latency_ms + 'ms' : '—' }}</td>
                  <td class="small muted nowrap">{{ fmtTime(l.created_at, true) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="card card-pad section-gap" v-if="tasks.length">
        <div class="card-title">📋 全部任务</div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>状态</th><th>任务</th><th>类型</th><th>间隔</th><th>通知</th><th>下次执行</th><th style="text-align:right;">操作</th></tr></thead>
            <tbody>
              <tr v-for="t in tasks" :key="t.id">
                <td><status-badge :status="t.last_status" :running="!!t.enabled"></status-badge></td>
                <td><div class="cell-main">{{ t.name }}</div></td>
                <td><span class="type-chip"><span class="ico">{{ adapterMeta(t.type).icon }}</span>{{ adapterMeta(t.type).name }}</span></td>
                <td class="nowrap">{{ fmtInterval(t.interval_minutes) }}</td>
                <td class="small muted nowrap">{{ NOTIFY_ON_LABELS[t.notify_on] || t.notify_on }}</td>
                <td class="small muted nowrap" v-if="t.enabled">{{ fmtCountdown(t.next_run_at) }}</td>
                <td class="small faint nowrap" v-else>已停用</td>
                <td>
                  <div class="actions">
                    <button class="btn btn-sm" @click="runTask(t)" :disabled="!t.enabled">执行</button>
                    <button class="btn btn-sm btn-ghost" @click="$root.go('tasks')">管理</button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>`,
};
