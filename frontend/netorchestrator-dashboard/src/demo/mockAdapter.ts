// Demo mode: an in-browser stand-in for the NetOrchestrator API.
// Enabled only when REACT_APP_DEMO=true (used for the GitHub Pages live preview).
// The real backend (cmd/api-gateway) is untouched; this just answers the same routes locally.
import { AxiosRequestConfig, AxiosResponse } from 'axios';

const KEY = 'netorch_demo_state_v1';
const now = () => new Date().toISOString();
let uid = 1000;
const nid = (p: string) => `${p}-${(++uid).toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;

type Obj = Record<string, any>;
interface State {
  networks: Obj[];
  nodes: Obj[];
  links: Obj[];
  policies: Obj[];
  alerts: Obj[];
}

function seed(): State {
  const t = now();
  const net = (id: string, name: string, description: string, subnet: string, gateway: string) => ({
    id, name, description, status: 'active', user_id: 'admin-uuid', created_at: t, updated_at: t,
    config: { subnet, gateway },
  });
  const node = (id: string, network_id: string, name: string, type: string, ip: string, x: number, y: number, os: string, image: string) => ({
    id, network_id, name, type, ip_address: ip, mac_address: `02:42:ac:11:00:${(uid++ % 99).toString(16).padStart(2, '0')}`,
    status: 'active', entity_id: `container_${name}`, created_at: t, updated_at: t,
    position: { x, y }, config: { cpu: 1, memory: 512, storage: 5, os, image },
  });
  const link = (id: string, network_id: string, a: string, b: string, name: string, bw: number, lat: number) => ({
    id, network_id, source_node_id: a, target_node_id: b, name, link_type: 'ethernet',
    bandwidth_mbps: bw, latency_ms: lat, status: 'active', created_at: t, updated_at: t, config: {},
  });
  const N = 'net-campus';
  const nodes = [
    node('n-r1', N, 'frr-core-1', 'router', '10.0.0.1', 400, 60, 'FRRouting 9', 'frrouting/frr:latest'),
    node('n-r2', N, 'frr-core-2', 'router', '10.0.0.2', 640, 60, 'FRRouting 9', 'frrouting/frr:latest'),
    node('n-fw', N, 'edge-fw', 'firewall', '10.0.0.254', 520, -60, 'Alpine nftables', 'alpine:latest'),
    node('n-s1', N, 'dist-sw-1', 'switch', '10.0.1.1', 300, 220, 'Open vSwitch', 'openvswitch:latest'),
    node('n-s2', N, 'dist-sw-2', 'switch', '10.0.2.1', 740, 220, 'Open vSwitch', 'openvswitch:latest'),
    node('n-h1', N, 'app-host-1', 'host', '10.0.1.11', 200, 380, 'Ubuntu 22.04', 'ubuntu:22.04'),
    node('n-h2', N, 'app-host-2', 'host', '10.0.1.12', 400, 380, 'Ubuntu 22.04', 'ubuntu:22.04'),
    node('n-h3', N, 'db-host', 'host', '10.0.2.11', 640, 380, 'Ubuntu 22.04', 'ubuntu:22.04'),
    node('n-h4', N, 'monitor-host', 'host', '10.0.2.12', 840, 380, 'Alpine', 'alpine:latest'),
  ];
  const links = [
    link('l1', N, 'n-fw', 'n-r1', 'fw-r1', 10000, 0.3),
    link('l2', N, 'n-fw', 'n-r2', 'fw-r2', 10000, 0.3),
    link('l3', N, 'n-r1', 'n-r2', 'r1-r2 (OSPF area 0)', 10000, 0.2),
    link('l4', N, 'n-r1', 'n-s1', 'r1-s1', 1000, 0.5),
    link('l5', N, 'n-r2', 'n-s2', 'r2-s2', 1000, 0.5),
    link('l6', N, 'n-r1', 'n-s2', 'r1-s2 (backup)', 1000, 0.7),
    link('l7', N, 'n-s1', 'n-h1', 's1-h1', 1000, 0.1),
    link('l8', N, 'n-s1', 'n-h2', 's1-h2', 1000, 0.1),
    link('l9', N, 'n-s2', 'n-h3', 's2-h3', 1000, 0.1),
    link('l10', N, 'n-s2', 'n-h4', 's2-h4', 1000, 0.1),
  ];
  const pol = (id: string, name: string, type: string, rules: Obj[]) => ({
    id, network_id: N, name, type, status: 'active', created_at: t, updated_at: t,
    config: { priority: 100, rules },
  });
  return {
    networks: [
      net(N, 'Campus Core (FRR + OVS)', 'Two FRRouting core routers, two distribution switches, app and DB hosts', '10.0.0.0/16', '10.0.0.254'),
      net('net-lab', 'Branch Lab', 'Small branch topology for testing policies', '172.20.0.0/24', '172.20.0.1'),
    ],
    nodes: [...nodes,
      node('n-b1', 'net-lab', 'branch-rtr', 'router', '172.20.0.1', 300, 100, 'FRRouting 9', 'frrouting/frr:latest'),
      node('n-b2', 'net-lab', 'branch-host', 'host', '172.20.0.10', 300, 280, 'Alpine', 'alpine:latest'),
    ],
    links: [...links, link('l11', 'net-lab', 'n-b1', 'n-b2', 'rtr-host', 1000, 0.2)],
    policies: [
      pol('p1', 'Allow web to app tier', 'firewall', [{ id: 'r1', name: 'allow-https', condition: { protocol: 'tcp', port: '443' }, action: { action: 'allow' }, priority: 100 }]),
      pol('p2', 'Block telnet', 'firewall', [{ id: 'r2', name: 'deny-telnet', condition: { protocol: 'tcp', port: '23' }, action: { action: 'deny' }, priority: 90 }]),
      pol('p3', 'DB only from app hosts', 'security', [{ id: 'r3', name: 'db-5432', condition: { protocol: 'tcp', port: '5432' }, action: { action: 'allow' }, priority: 110 }]),
    ],
    alerts: [
      { id: 'a1', title: 'OSPF neighbor flap on frr-core-2', description: 'Adjacency to frr-core-1 reset twice in 10 min', severity: 'warning', status: 'open', source_type: 'node', source_id: 'n-r2', created_at: t, updated_at: t },
      { id: 'a2', title: 'High CPU on db-host', description: 'CPU above 85% for 5 minutes', severity: 'critical', status: 'open', source_type: 'node', source_id: 'n-h3', created_at: t, updated_at: t },
    ],
  };
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* fall through */ }
  return seed();
}
let state: State = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ } };

const hash = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const wave = (seedStr: string, base: number, amp: number) => {
  const m = Math.floor(Date.now() / 3000);
  return Math.max(0, +(base + amp * Math.sin((m + (hash(seedStr) % 50)) / 4) + ((hash(seedStr + m) % 100) / 100) * amp * 0.4).toFixed(1));
};

function reply(config: AxiosRequestConfig, data: any, status = 200): Promise<AxiosResponse> {
  const res: AxiosResponse = { data, status, statusText: status < 400 ? 'OK' : 'Error', headers: {}, config: config as any, request: {} };
  if (status >= 400) {
    const err: any = new Error(`Request failed with status code ${status}`);
    err.response = res; err.config = config; err.isAxiosError = true;
    return new Promise((_, rej) => setTimeout(() => rej(err), 80));
  }
  return new Promise((r) => setTimeout(() => r(res), 80));
}

function nodeMetric(entity: string, metric: string) {
  const cfg: Record<string, [number, number, string]> = {
    cpu_percent: [30, 20, '%'], memory_percent: [45, 15, '%'], memory_usage_mb: [260, 80, 'MB'],
    network_rx_mb: [12, 9, 'MB'], pids: [24, 8, 'count'],
  };
  const [base, amp, unit] = cfg[metric] || [10, 5, ''];
  const key = entity + metric;
  const last10 = Array.from({ length: 10 }, (_, i) => +(wave(key + i, base, amp)).toFixed(1));
  const cur = last10[9];
  return {
    entity_id: entity, entity_type: 'node', metric_name: metric, current_value: cur, unit, timestamp: now(),
    statistics: { count: 120, average: +(last10.reduce((a, b) => a + b, 0) / 10).toFixed(1), minimum: Math.min(...last10), maximum: Math.max(...last10), last_10_values: last10 },
    status: 'ok',
  };
}

export async function demoAdapter(config: AxiosRequestConfig): Promise<AxiosResponse> {
  const method = (config.method || 'get').toLowerCase();
  const url = (config.url || '').replace(/^https?:\/\/[^/]+/, '');
  const [path, qs] = url.split('?');
  const q = new URLSearchParams(qs || '');
  let body: Obj = {};
  try { body = typeof config.data === 'string' ? JSON.parse(config.data) : (config.data || {}); } catch { body = {}; }
  const seg = path.replace(/^\/api\/v1\//, '').split('/').filter(Boolean);
  const touch = (o: Obj) => { o.updated_at = now(); return o; };

  // auth
  if (seg[0] === 'auth') {
    const user = { id: 'admin-uuid', username: 'admin', email: 'admin@netorchestrator.demo', role: 'admin' };
    if (seg[1] === 'login') {
      if (body.username === 'admin' && body.password === 'admin123') return reply(config, { access_token: 'demo-token', refresh_token: 'demo-refresh', user });
      if (body.username === 'user' && body.password === 'user123') return reply(config, { access_token: 'demo-token', refresh_token: 'demo-refresh', user: { ...user, id: 'user-uuid', username: 'user', role: 'user' } });
      return reply(config, { error: 'Invalid credentials' }, 401);
    }
    if (seg[1] === 'refresh') return reply(config, { access_token: 'demo-token', refresh_token: 'demo-refresh' });
    return reply(config, { user });
  }

  // networks
  if (seg[0] === 'networks') {
    if (seg.length === 1) {
      if (method === 'get') return reply(config, { networks: state.networks });
      const n = { id: nid('net'), status: 'active', user_id: 'admin-uuid', created_at: now(), updated_at: now(), config: {}, description: '', ...body };
      state.networks.push(n); save(); return reply(config, { network: n }, 201);
    }
    const id = seg[1];
    const net = state.networks.find((n) => n.id === id);
    if (!net) return reply(config, { error: 'network not found' }, 404);
    if (seg.length === 2) {
      if (method === 'get') return reply(config, { network: net });
      if (method === 'put') { Object.assign(net, body); touch(net); save(); return reply(config, { network: net }); }
      if (method === 'delete') {
        state.networks = state.networks.filter((n) => n.id !== id);
        state.nodes = state.nodes.filter((n) => n.network_id !== id);
        state.links = state.links.filter((n) => n.network_id !== id);
        state.policies = state.policies.filter((n) => n.network_id !== id);
        save(); return reply(config, { message: 'deleted' });
      }
    }
    const sub = seg[2];
    if (['start', 'stop', 'restart'].includes(sub)) {
      net.status = sub === 'stop' ? 'stopped' : 'active'; touch(net); save(); return reply(config, { message: `${sub} ok` });
    }
    if (sub === 'nodes' || sub === 'links' || sub === 'policies') {
      const list: Obj[] = (state as any)[sub];
      const single = sub.slice(0, -1);
      if (seg.length === 3) {
        if (method === 'get') return reply(config, { [sub]: list.filter((x) => x.network_id === id) });
        const base: Obj = { id: nid(single[0]), network_id: id, status: 'active', created_at: now(), updated_at: now(), config: {} };
        if (sub === 'nodes') Object.assign(base, { entity_id: `container_${body.name || base.id}`, mac_address: '02:42:ac:11:00:aa', position: { x: 300 + Math.random() * 400, y: 80 + Math.random() * 300 } });
        const item = { ...base, ...body };
        list.push(item); save(); return reply(config, { [single]: item }, 201);
      }
      const itemId = seg[3];
      const item = list.find((x) => x.id === itemId);
      if (!item) return reply(config, { error: `${single} not found` }, 404);
      if (method === 'put') { Object.assign(item, body); touch(item); save(); return reply(config, { [single]: item }); }
      if (method === 'delete') { removeItem(sub, itemId); return reply(config, { message: 'deleted' }); }
      return reply(config, { [single]: item });
    }
    if (sub === 'enhanced-topology') {
      return reply(config, { topology: { network: net, nodes: state.nodes.filter((x) => x.network_id === id), links: state.links.filter((x) => x.network_id === id) } });
    }
  }

  // all nodes (used by the overview page in demo mode)
  if (seg[0] === 'nodes' && !seg[1] && method === 'get') return reply(config, { nodes: state.nodes });

  // flat node/link/policy routes
  if (['nodes', 'links', 'policies'].includes(seg[0]) && seg[1]) {
    const sub = seg[0];
    const list: Obj[] = (state as any)[sub];
    const single = sub.slice(0, -1);
    const item = list.find((x) => x.id === seg[1]);
    if (!item) return reply(config, { error: `${single} not found` }, 404);
    if (seg[2] && ['start', 'stop', 'restart'].includes(seg[2])) { item.status = seg[2] === 'stop' ? 'stopped' : 'active'; touch(item); save(); return reply(config, { message: 'ok' }); }
    if (method === 'put') { Object.assign(item, body); touch(item); save(); return reply(config, { [single]: item }); }
    if (method === 'delete') { removeItem(sub, seg[1]); return reply(config, { message: 'deleted' }); }
    return reply(config, { [single]: item });
  }

  // metrics
  if (seg[0] === 'metrics') {
    if (seg[1] === 'summary') {
      const cpu = wave('cpu', 38, 14), mem = wave('mem', 52, 10);
      return reply(config, {
        health: { score: 94, status: 'healthy' }, timestamp: now(), uptime: '6d 14h 22m',
        performance: { response_time_avg_ms: wave('rt', 42, 8), response_time_p95_ms: wave('p95', 95, 15), response_time_p99_ms: wave('p99', 160, 25), throughput_req_per_sec: wave('tp', 420, 80), error_rate_percent: 0.4, success_rate_percent: 99.6 },
        resources: {
          cpu: { usage_percent: cpu, cores_used: +(cpu / 25).toFixed(1), cores_total: 4 },
          memory: { usage_percent: mem, used_mb: Math.round(mem * 160), total_mb: 16000 },
          storage: { usage_percent: 41, used_gb: 82, total_gb: 200 },
          network: { bandwidth_usage_percent: wave('bw', 33, 12), packets_in: Math.round(wave('pi', 90000, 9000)), packets_out: Math.round(wave('po', 84000, 9000)), errors: 3, active_connections: Math.round(wave('ac', 240, 30)) },
        },
        infrastructure: { networks: { total: state.networks.length }, nodes: { total: state.nodes.length } },
      });
    }
    if (seg[1] === 'network' && seg[2]) {
      const links = state.links.filter((l) => l.network_id === seg[2]);
      const nodes = state.nodes.filter((n) => n.network_id === seg[2]);
      const by: Record<string, number> = {};
      nodes.filter((n) => n.status === 'active').forEach((n) => { by[n.type] = (by[n.type] || 0) + 1; });
      const net = state.networks.find((n) => n.id === seg[2]);
      return reply(config, {
        network_id: seg[2], network_name: net?.name || '',
        containers: { total_active: nodes.filter((n) => n.status === 'active').length, by_node_type: by },
        links: { total_links: links.length, active_links: links.filter((l) => l.status === 'active').length, down_links: links.filter((l) => l.status !== 'active').length },
      });
    }
    if (q.get('entity_id')) return reply(config, nodeMetric(q.get('entity_id')!, q.get('metric_name') || 'cpu_percent'));
    return reply(config, { metrics: [] });
  }

  // monitoring
  if (seg[0] === 'monitoring') {
    if (seg[1] === 'alerts') {
      if (seg[3] === 'acknowledge' || seg[3] === 'resolve') {
        const a = state.alerts.find((x) => x.id === seg[2]);
        if (a) { a.status = seg[3] === 'resolve' ? 'resolved' : 'acknowledged'; save(); }
        return reply(config, { message: 'ok' });
      }
      return reply(config, { alerts: state.alerts });
    }
    if (seg[3] === 'health') return reply(config, { health: { status: 'healthy', uptime: 99.9, cpu_usage: 35, memory_usage: 48, disk_usage: 41, network_latency: 0.6 } });
    return reply(config, { metrics: [] });
  }

  // AI-ish endpoints (canned responses; the real backend calls an LLM)
  if (seg[0] === 'ai' && seg[1] === 'provision') {
    const text: string = body.text || '';
    const routers = /(\d+)\s*router/i.exec(text)?.[1];
    return reply(config, {
      network: { name: 'Generated network', description: text.slice(0, 120) },
      spec: { topology: /star/i.test(text) ? 'star' : /ring/i.test(text) ? 'ring' : 'mesh', routers: Number(routers || 2) },
      demo: true,
    });
  }
  if (seg[0] === 'intelligence') {
    return reply(config, {
      confidence: 0.87,
      insights: ['db-host CPU is trending above 80% during peak hours', 'r1-s2 backup link carries no traffic, OSPF cost can be tuned', 'frr-core-2 shows two OSPF adjacency resets in the last hour'],
      processing_time: '412ms',
      metadata: { features_analyzed: 24, analysis_type: 'Network Performance (demo)', model_version: 'demo-1' },
      data: { output: 'Demo mode: canned analysis. In the full stack this calls an LLM over the live metrics store.', duration: 412, reasoning: ['Compared CPU across hosts', 'Checked link utilisation', 'Checked routing adjacency stability'] },
    });
  }
  if (seg[0] === 'health') return reply(config, { health: { status: 'healthy', uptime: 99.9, cpu_usage: 35, memory_usage: 48, disk_usage: 41, network_latency: 0.6 } });

  return reply(config, {});
}

function removeItem(kind: string, id: string) {
  if (kind === 'nodes') {
    state.nodes = state.nodes.filter((n) => n.id !== id);
    state.links = state.links.filter((l) => l.source_node_id !== id && l.target_node_id !== id);
  } else {
    (state as any)[kind] = (state as any)[kind].filter((n: Obj) => n.id !== id);
  }
  save();
}

export const DEMO_MODE = process.env.REACT_APP_DEMO === 'true';
export const resetDemo = () => { state = seed(); save(); };
