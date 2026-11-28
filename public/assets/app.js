import { createApp, computed } from './vendor/vue.esm-browser.prod.js';
import { store, parseHash, go, toggleTheme, toast } from './store.js';
import { api } from './api.js';
import { registerComponents } from './components/ui.js';
import LoginPage from './pages/login.js';
import DashboardPage from './pages/dashboard.js';
import TasksPage from './pages/tasks.js';
import LogsPage from './pages/logs.js';
import NotifyPage from './pages/notify.js';
import ProfilePage from './pages/profile.js';
import AdminPage from './pages/admin.js';

/** 路由表：name → 页面组件 */
const ROUTES = {
  dashboard: { component: DashboardPage, title: '仪表盘', icon: '📊' },
  tasks: { component: TasksPage, title: '保活任务', icon: '📋' },
  logs: { component: LogsPage, title: '执行日志', icon: '🕘' },
  notify: { component: NotifyPage, title: '通知设置', icon: '📲' },
  profile: { component: ProfilePage, title: '个人资料', icon: '👤' },
  admin: { component: AdminPage, title: '管理后台', icon: '🛠️' },
};

const NAV_ITEMS = ['dashboard', 'tasks', 'logs', 'notify'];
const MOBILE_NAV = ['dashboard', 'tasks', 'logs', 'profile'];

const App = {
  computed: {
    store() { return store; },
    isLoggedIn() { return !!store.user; },
    isAuthPage() { return store.route.name === 'login' || store.route.name === 'register'; },
    currentRoute() { return store.route.name; },
    currentMeta() { return ROUTES[store.route.name] || ROUTES.dashboard; },
    navItems() { return NAV_ITEMS; },
    mobileNav() { return MOBILE_NAV; },
    routeMeta() { return ROUTES; },
    pageComponent() {
      if (!this.isLoggedIn) return LoginPage;
      if (this.isAuthPage) return DashboardPage;
      if (!ROUTES[store.route.name]) return DashboardPage;
      if (store.route.name === 'admin' && store.user.role !== 'admin') return DashboardPage;
      return ROUTES[store.route.name].component;
    },
  },
  methods: {
    go,
    toggleTheme,
    navTitle(name) { return ROUTES[name]?.title || name; },
    navIcon(name) { return ROUTES[name]?.icon || '·'; },
    isActive(name) { return store.route.name === name; },
    initial(u) { return (u.username || u.email || '?').slice(0, 1).toUpperCase(); },
    async logout() {
      store.user = null;
      store.token = '';
      localStorage.removeItem('keepflare_token');
      localStorage.removeItem('keepflare_user');
      go('login');
      toast('已退出登录', 'success');
    },
  },
  async created() {
    store.route = parseHash();
    window.addEventListener('hashchange', () => {
      store.route = parseHash();
      window.scrollTo(0, 0);
    });
    try {
      const data = await api('/public/settings');
      store.site = data;
      document.title = data.site_name || 'KeepFlare';
    } catch {
      /* 沿用默认值 */
    }
  },
  template: `
    <template v-if="!isLoggedIn || isAuthPage">
      <component :is="pageComponent"></component>
    </template>

    <div v-else class="layout">
      <aside class="sidebar">
        <div class="brand">
          <div class="brand-icon">🔥</div>
          <div>{{ store.site.site_name || 'KeepFlare' }}<small>云服务保活平台</small></div>
        </div>
        <nav class="nav">
          <div class="nav-section">控制台</div>
          <div v-for="name in navItems" :key="name" class="nav-item" :class="{active: isActive(name)}" @click="go(name)">
            <span class="ico">{{ navIcon(name) }}</span>{{ navTitle(name) }}
          </div>
          <template v-if="store.user && store.user.role === 'admin'">
            <div class="nav-section">管理</div>
            <div class="nav-item" :class="{active: isActive('admin')}" @click="go('admin')">
              <span class="ico">🛠️</span>管理后台
            </div>
          </template>
          <div class="nav-section">账号</div>
          <div class="nav-item" :class="{active: isActive('profile')}" @click="go('profile')">
            <span class="ico">👤</span>个人资料
          </div>
        </nav>
      </aside>

      <div class="main">
        <header class="topbar">
          <div class="topbar-title">{{ currentMeta.icon }} {{ currentMeta.title }}</div>
          <div class="topbar-spacer"></div>
          <button class="btn btn-ghost btn-icon" :title="store.theme === 'dark' ? '切换浅色' : '切换深色'" @click="toggleTheme">
            {{ store.theme === 'dark' ? '☀️' : '🌙' }}
          </button>
          <div class="userchip">
            <div class="avatar">{{ initial(store.user) }}</div>
            {{ store.user.username || store.user.email }}
            <button class="link-btn danger" style="margin-left:6px;" @click="logout">退出</button>
          </div>
        </header>

        <main class="content">
          <component :is="pageComponent"></component>
        </main>

        <nav class="mobile-nav">
          <div v-for="name in mobileNav" :key="name" class="nav-item" :class="{active: isActive(name)}" @click="go(name)">
            <span class="ico">{{ navIcon(name) }}</span>{{ navTitle(name) }}
          </div>
        </nav>
      </div>

      <div class="toasts">
        <div v-for="t in store.toasts" :key="t.id" class="toast" :class="t.type">{{ t.type === 'success' ? '✅' : t.type === 'error' ? '⚠️' : 'ℹ️' }} {{ t.message }}</div>
      </div>
    </div>

    <div class="toasts" v-if="!isLoggedIn || isAuthPage">
      <div v-for="t in store.toasts" :key="t.id" class="toast" :class="t.type">{{ t.type === 'success' ? '✅' : t.type === 'error' ? '⚠️' : 'ℹ️' }} {{ t.message }}</div>
    </div>
  `,
};

const app = createApp(App);
registerComponents(app);
app.mount('#app');
