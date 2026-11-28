import { api } from '../api.js';
import { store, toast, fmtTime } from '../store.js';

/**
 * 执行日志：按任务 / 状态筛选 + 分页
 */
export default {
  data() {
    return {
      loading: true,
      logs: [],
      total: 0,
      limit: 50,
      offset: 0,
      taskId: sessionStorage.getItem('keepflare_log_task') || '',
      status: '',
      tasks: [],
    };
  },
  async mounted() {
    sessionStorage.removeItem('keepflare_log_task');
    try {
      const [logsData, tasksData] = await Promise.all([
        this.fetchLogs(),
        api('/tasks'),
      ]);
      this.tasks = tasksData.tasks;
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      this.loading = false;
    }
  },
  methods: {
    fmtTime,
    async fetchLogs() {
      const params = new URLSearchParams({ limit: this.limit, offset: this.offset });
      if (this.taskId) params.set('task_id', this.taskId);
      if (this.status) params.set('status', this.status);
      const data = await api('/logs?' + params.toString());
      this.logs = data.logs;
      this.total = data.total;
    },
    async onFilter() {
      this.offset = 0;
      this.loading = true;
      try {
        await this.fetchLogs();
      } catch (e) {
        toast(e.message, 'error');
      } finally {
        this.loading = false;
      }
    },
    async onPage(offset) {
      this.offset = offset;
      try {
        await this.fetchLogs();
      } catch (e) {
        toast(e.message, 'error');
      }
    },
    adapterIcon(type) {
      return (store.adapters || []).find((a) => a.type === type)?.icon || '❓';
    },
  },
  template: `
    <div class="toolbar">
      <select class="select" v-model="taskId" @change="onFilter" style="width:220px;">
        <option value="">全部任务</option>
        <option v-for="t in tasks" :key="t.id" :value="t.id">{{ t.name }}</option>
      </select>
      <select class="select" v-model="status" @change="onFilter" style="width:140px;">
        <option value="">全部状态</option>
        <option value="ok">✅ 成功</option>
        <option value="fail">❌ 失败</option>
      </select>
      <div class="toolbar-spacer"></div>
      <span class="small muted">共 {{ total }} 条记录（保留 30 天）</span>
    </div>

    <div class="loading" v-if="loading">加载中…</div>
    <div class="card" v-else-if="!logs.length">
      <empty-state icon="📭" title="暂无日志" hint="任务执行后这里会记录每次结果"></empty-state>
    </div>
    <template v-else>
      <div class="card table-wrap">
        <table class="table">
          <thead><tr><th>时间</th><th>任务</th><th>状态</th><th>耗时</th><th>结果信息</th></tr></thead>
          <tbody>
            <tr v-for="l in logs" :key="l.id">
              <td class="small muted nowrap mono">{{ fmtTime(l.created_at, true) }}</td>
              <td>
                <div class="cell-main">{{ l.task_name || '已删除任务' }}</div>
                <div class="cell-sub"><span class="type-chip"><span class="ico">{{ adapterIcon(l.task_type) }}</span>{{ l.task_type }}</span></div>
              </td>
              <td><status-badge :status="l.status"></status-badge></td>
              <td class="mono">{{ l.latency_ms != null ? l.latency_ms + 'ms' : '—' }}</td>
              <td class="small muted" style="max-width:420px; word-break:break-all;">{{ l.message || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <pagination :total="total" :limit="limit" :offset="offset" @change="onPage"></pagination>
    </template>`,
};
