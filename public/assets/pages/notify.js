import { api } from '../api.js';
import { toast } from '../store.js';

/**
 * 通知设置：多渠道绑定 + 保存 + 测试发送
 */
export default {
  data() {
    return {
      loading: true,
      channelTypes: [],
      channels: [],
      saving: false,
      testingIndex: null,
    };
  },
  async mounted() {
    try {
      const data = await api('/notify');
      this.channelTypes = data.channel_types;
      this.channels = data.channels.map((c) => ({ ...c }));
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      this.loading = false;
    }
  },
  computed: {
    addedTypes() { return new Set(this.channels.map((c) => c.type)); },
    availableTypes() { return this.channelTypes.filter((t) => !this.addedTypes.has(t.type)); },
  },
  methods: {
    metaOf(type) {
      return this.channelTypes.find((t) => t.type === type) || { name: type, icon: '❓', fields: [] };
    },
    addChannel(type) {
      const meta = this.metaOf(type);
      const ch = { type, enabled: true };
      for (const f of meta.fields) {
        if (f.default !== undefined) ch[f.key] = f.default;
      }
      this.channels.push(ch);
    },
    removeChannel(index) {
      if (!confirm('确定移除该渠道配置？')) return;
      this.channels.splice(index, 1);
    },
    async save() {
      this.saving = true;
      try {
        await api('/notify', { method: 'PUT', body: { channels: this.channels } });
        toast('通知渠道配置已保存', 'success');
      } catch (e) {
        toast(e.message, 'error');
      } finally {
        this.saving = false;
      }
    },
    async test(index) {
      this.testingIndex = index;
      try {
        await api('/notify/test', { method: 'POST', body: { index } });
        toast('测试消息已发送，请查收', 'success');
      } catch (e) {
        toast(`测试失败：${e.message}`, 'error', 6000);
      } finally {
        this.testingIndex = null;
      }
    },
  },
  template: `
    <div class="loading" v-if="loading">加载中…</div>
    <template v-else>
      <div class="toolbar">
        <select class="select" style="width:220px;" @change="addChannel($event.target.value); $event.target.value = ''" :disabled="!availableTypes.length">
          <option value="" selected>＋ 添加通知渠道…</option>
          <option v-for="t in availableTypes" :key="t.type" :value="t.type">{{ t.icon }} {{ t.name }}</option>
        </select>
        <div class="toolbar-spacer"></div>
        <button class="btn btn-primary" @click="save" :disabled="saving">{{ saving ? '保存中…' : '保存全部配置' }}</button>
      </div>

      <div class="card" v-if="!channels.length">
        <empty-state icon="🔕" title="尚未绑定通知渠道" hint="添加 Telegram / Discord / Bark / Server酱 / Webhook / 邮件，接收任务失败与恢复提醒">
        </empty-state>
      </div>

      <div class="channel-grid" v-else>
        <div class="card card-pad" v-for="(ch, index) in channels" :key="index">
          <div class="channel-head">
            <span class="emoji-lg">{{ metaOf(ch.type).icon }}</span>
            <span class="name">{{ metaOf(ch.type).name }}</span>
            <label class="switch" :title="ch.enabled ? '已启用' : '已禁用'">
              <input type="checkbox" v-model="ch.enabled" />
              <span class="track"></span>
            </label>
            <button class="btn btn-sm btn-ghost" @click="test(index)" :disabled="testingIndex === index || !ch.enabled">
              {{ testingIndex === index ? '发送中…' : '测试' }}
            </button>
            <button class="btn btn-sm btn-danger" @click="removeChannel(index)">移除</button>
          </div>
          <div class="field" v-for="f in metaOf(ch.type).fields" :key="f.key" style="margin-bottom:10px;">
            <label>{{ f.label }} <span class="req" v-if="f.required">*</span></label>
            <input class="input" v-if="f.type === 'password'" v-model="ch[f.key]" type="password" :placeholder="f.placeholder" autocomplete="off" />
            <input class="input" v-else v-model="ch[f.key]" type="text" :placeholder="f.placeholder" />
            <div class="help" v-if="f.help">{{ f.help }}</div>
          </div>
          <div class="help" style="margin-top:8px;">修改后请点击右上角「保存全部配置」，再进行测试。</div>
        </div>
      </div>

      <div class="card card-pad section-gap">
        <div class="card-title">📖 通知策略说明</div>
        <p class="small muted" style="line-height:2;">
          每个任务可独立选择通知策略（在任务编辑器中设置）：<br>
          <b>仅失败时</b> —— 任务从正常转为失败时推送一次，避免重复轰炸；<br>
          <b>失败与恢复</b> —— 失败时推送，恢复时再推送一次，完整闭环；<br>
          <b>每次执行</b> —— 每轮执行结果都推送（高频任务慎选）；<br>
          <b>从不</b> —— 不推送。
        </p>
      </div>
    </template>`,
};
