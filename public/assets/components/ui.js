/**
 * 共享 UI 小组件（全局注册）
 */

/** 状态徽章：ok / fail / pending(null) */
export const StatusBadge = {
  props: { status: { type: String, default: null }, running: Boolean },
  computed: {
    cls() {
      if (this.status === 'ok') return 'ok';
      if (this.status === 'fail') return 'fail';
      return 'pending';
    },
    label() {
      if (this.status === 'ok') return '正常';
      if (this.status === 'fail') return '失败';
      return '待执行';
    },
  },
  template: `<span class="badge" :class="cls"><span class="dot" :class="[cls, { pulse: running && status === null }]"></span>{{ label }}</span>`,
};

/** 统计卡片 */
export const StatCard = {
  props: { icon: String, label: String, value: [String, Number], sub: String, tone: { type: String, default: '' } },
  template: `
    <div class="stat-card" :class="tone">
      <div class="label">{{ icon }} {{ label }}</div>
      <div class="value">{{ value }}</div>
      <div class="sub" v-if="sub">{{ sub }}</div>
    </div>`,
};

/** 空状态 */
export const EmptyState = {
  props: { icon: { type: String, default: '📭' }, title: String, hint: String },
  template: `
    <div class="empty">
      <div class="ico">{{ icon }}</div>
      <div class="title">{{ title }}</div>
      <div class="hint" v-if="hint">{{ hint }}</div>
      <slot></slot>
    </div>`,
};

/** 模态框 */
export const Modal = {
  props: { open: Boolean, title: String, large: Boolean },
  emits: ['close'],
  template: `
    <teleport to="body">
      <div v-if="open" class="modal-overlay" @click.self="$emit('close')">
        <div class="modal" :class="{ 'modal-lg': large }">
          <div class="modal-head">
            <div class="title">{{ title }}</div>
            <button class="modal-close" @click="$emit('close')">✕</button>
          </div>
          <div class="modal-body"><slot></slot></div>
          <div class="modal-foot" v-if="$slots.foot"><slot name="foot"></slot></div>
        </div>
      </div>
    </teleport>`,
};

/** 分页器 */
export const Pagination = {
  props: { total: { type: Number, default: 0 }, limit: { type: Number, default: 50 }, offset: { type: Number, default: 0 } },
  emits: ['change'],
  computed: {
    page() { return Math.floor(this.offset / this.limit) + 1; },
    pages() { return Math.max(1, Math.ceil(this.total / this.limit)); },
  },
  methods: {
    go(p) {
      if (p < 1 || p > this.pages || p === this.page) return;
      this.$emit('change', (p - 1) * this.limit);
    },
  },
  template: `
    <div class="pagination" v-if="total > limit">
      <span>共 {{ total }} 条 · 第 {{ page }}/{{ pages }} 页</span>
      <button class="btn btn-sm btn-ghost" :disabled="page <= 1" @click="go(page - 1)">上一页</button>
      <button class="btn btn-sm btn-ghost" :disabled="page >= pages" @click="go(page + 1)">下一页</button>
    </div>`,
};

/** 加载中 */
export const Loading = {
  template: `<div class="loading">加载中…</div>`,
};

export function registerComponents(app) {
  app.component('StatusBadge', StatusBadge);
  app.component('StatCard', StatCard);
  app.component('EmptyState', EmptyState);
  app.component('Modal', Modal);
  app.component('Pagination', Pagination);
  app.component('Loading', Loading);
}
