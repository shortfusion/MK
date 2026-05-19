import React, { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';

class ClusterSimulator {
  constructor() {
    this.time = 0;
    this.eventClock = 0;
    this.baseMetrics = {
      'pod-checkout-ui': { cpu: 35, variance: 15, baseReplicas: 3, maxReplicas: 8 },
      'pod-payment-svc': { cpu: 50, variance: 20, baseReplicas: 5, maxReplicas: 12 },
      'ext-stripe-api': { cpu: 0, variance: 0, baseReplicas: 1, maxReplicas: 1 },
      'prom-scraper': { cpu: 10, variance: 5, baseReplicas: 1, maxReplicas: 3 },
      'helm-release-payments': { cpu: 0, variance: 0, baseReplicas: 1, maxReplicas: 1 },
      'kube-scheduler': { cpu: 20, variance: 10, baseReplicas: 2, maxReplicas: 3 },
      'kube-apiserver': { cpu: 35, variance: 15, baseReplicas: 3, maxReplicas: 5 },
      'containerd-socket': { cpu: 8, variance: 5, baseReplicas: 1, maxReplicas: 1 },
      'envoy-sidecar': { cpu: 12, variance: 8, baseReplicas: 5, maxReplicas: 10 },
      'node-pool-primary': { cpu: 60, variance: 15, baseReplicas: 20, maxReplicas: 30 },
      'node-pool-control': { cpu: 25, variance: 10, baseReplicas: 3, maxReplicas: 5 }
    };
    
    this.transientServices = [
      { id: 'pod-analytics', type: 'Pod', label: 'Analytics', pos: {x: 300, y: 500}, layer: 6, cpu: 45, variance: 25, baseReplicas: 2, maxReplicas: 8 },
      { id: 'pod-redis', type: 'Pod', label: 'Redis', pos: {x: 700, y: 400}, layer: 6, cpu: 30, variance: 20, baseReplicas: 3, maxReplicas: 8 },
      { id: 'cronjob-backup', type: 'CronJob', label: 'Backup', pos: {x: 750, y: 750}, layer: 5, cpu: 60, variance: 30, baseReplicas: 1, maxReplicas: 2 },
      { id: 'pod-notification', type: 'Pod', label: 'Notifications', pos: {x: 500, y: 700}, layer: 6, cpu: 35, variance: 20, baseReplicas: 2, maxReplicas: 6 },
      { id: 'pod-search', type: 'Pod', label: 'Search Engine', pos: {x: 350, y: 350}, layer: 6, cpu: 55, variance: 25, baseReplicas: 3, maxReplicas: 10 },
      { id: 'pod-ml-inference', type: 'Pod', label: 'ML Inference', pos: {x: 250, y: 600}, layer: 6, cpu: 70, variance: 30, baseReplicas: 1, maxReplicas: 5 },
      { id: 'job-data-migration', type: 'Job', label: 'Data Migration', pos: {x: 400, y: 700}, layer: 5, cpu: 85, variance: 15, baseReplicas: 1, maxReplicas: 1 },
      { id: 'pod-websocket', type: 'Pod', label: 'WebSocket', pos: {x: 650, y: 350}, layer: 6, cpu: 40, variance: 25, baseReplicas: 4, maxReplicas: 12 }
    ];
    
    this.currentState = {};
    this.activeTransients = new Set();
    
    Object.keys(this.baseMetrics).forEach(id => {
      this.currentState[id] = {
        cpu: this.baseMetrics[id].cpu,
        replicas: this.baseMetrics[id].baseReplicas,
        status: 'Running',
        spikeUntil: 0,
        failUntil: 0,
        scaleUntil: 0
      };
    });
  }
  
  generateCPU(id, base) {
    const metrics = base || this.baseMetrics[id];
    const state = this.currentState[id];
    if (!state) return 0;
    
    if (state.spikeUntil > this.time) {
      return Math.min(98, metrics.cpu + metrics.variance * 2 + Math.random() * 20);
    }
    
    const noise = (Math.random() - 0.5) * metrics.variance;
    state.cpu = state.cpu * 0.8 + (metrics.cpu + noise) * 0.2;
    return Math.max(0, Math.min(100, state.cpu));
  }
  
  generateReplicas(id, base) {
    const metrics = base || this.baseMetrics[id];
    const state = this.currentState[id];
    if (!state) return metrics.baseReplicas;
    
    if (state.scaleUntil > this.time) {
      const target = Math.min(metrics.maxReplicas, metrics.baseReplicas + 4);
      state.replicas = Math.round(state.replicas * 0.6 + target * 0.4); // Faster scaling
      return state.replicas;
    }
    
    // More aggressive auto-scaling
    if (state.cpu > 65 && state.replicas < metrics.maxReplicas) {
      state.replicas = Math.min(metrics.maxReplicas, state.replicas + 1);
    } else if (state.cpu < 35 && state.replicas > metrics.baseReplicas) {
      state.replicas = Math.max(metrics.baseReplicas, state.replicas - 1);
    }
    
    return state.replicas;
  }
  
  tick() {
    this.time++;
    this.eventClock++;
    
    if (this.eventClock % 3 === 0) { // Check events more frequently
      // Traffic spike - 5% chance
      if (Math.random() < 0.05) {
        ['pod-checkout-ui', 'pod-payment-svc', 'envoy-sidecar'].forEach(id => {
          if (this.currentState[id]) {
            this.currentState[id].spikeUntil = this.time + 20;
            this.currentState[id].scaleUntil = this.time + 25;
          }
        });
      }
      
      // Autoscale random service - 8% chance
      if (Math.random() < 0.08) {
        const scalable = ['pod-checkout-ui', 'pod-payment-svc', 'envoy-sidecar', 'node-pool-primary'];
        const target = scalable[Math.floor(Math.random() * scalable.length)];
        if (this.currentState[target]) {
          this.currentState[target].scaleUntil = this.time + 30;
          this.currentState[target].spikeUntil = this.time + 25;
        }
      }
      
      // Spawn transient service - 10% chance
      if (Math.random() < 0.10 && this.activeTransients.size < this.transientServices.length) {
        const available = this.transientServices.filter(s => !this.activeTransients.has(s.id));
        if (available.length > 0) {
          const service = available[Math.floor(Math.random() * available.length)];
          this.activeTransients.add(service.id);
          this.currentState[service.id] = {
            cpu: service.cpu,
            replicas: service.baseReplicas,
            status: 'Running',
            spikeUntil: 0,
            failUntil: 0,
            scaleUntil: this.time + 15, // Start with scaling
            removeAt: this.time + (30 + Math.random() * 40) // 30-70 seconds
          };
        }
      }
      
      // Remove transient service - 8% chance
      if (Math.random() < 0.08 && this.activeTransients.size > 0) {
        const active = Array.from(this.activeTransients);
        const toRemove = active[Math.floor(Math.random() * active.length)];
        this.activeTransients.delete(toRemove);
        delete this.currentState[toRemove];
      }
      
      // Random failure - 2% chance
      if (Math.random() < 0.02) {
        const allServices = Object.keys(this.currentState).filter(id => 
          id.startsWith('pod-') && this.currentState[id]
        );
        if (allServices.length > 0) {
          const victim = allServices[Math.floor(Math.random() * allServices.length)];
          this.currentState[victim].failUntil = this.time + 10;
        }
      }
    }
    
    // Auto-remove expired transient services
    Array.from(this.activeTransients).forEach(id => {
      const state = this.currentState[id];
      if (state && state.removeAt && state.removeAt <= this.time) {
        this.activeTransients.delete(id);
        delete this.currentState[id];
      }
    });
  }
  
  getData() {
    const baseNodes = {
      'pod-checkout-ui': { type: 'Pod', label: 'Checkout UI', pos: {x: 400, y: 400}, layer: 6 },
      'pod-payment-svc': { type: 'Pod', label: 'Payment API', pos: {x: 600, y: 600}, layer: 6 },
      'ext-stripe-api': { type: 'External', label: 'Stripe GW', pos: {x: 800, y: 800}, layer: 6 },
      'prom-scraper': { type: 'Agent', label: 'Prometheus', pos: {x: 200, y: 200}, layer: 5 },
      'helm-release-payments': { type: 'Config', label: 'Helm: Payments', pos: {x: 600, y: 600}, layer: 4 },
      'kube-scheduler': { type: 'ControlPlane', label: 'Scheduler', pos: {x: 500, y: 100}, layer: 3 },
      'kube-apiserver': { type: 'ControlPlane', label: 'API Server', pos: {x: 500, y: 300}, layer: 3 },
      'containerd-socket': { type: 'Runtime', label: 'Containerd', pos: {x: 550, y: 550}, layer: 2 },
      'envoy-sidecar': { type: 'Proxy', label: 'Envoy', pos: {x: 600, y: 600}, layer: 2 },
      'node-pool-primary': { type: 'NodePool', label: 'Node Pool', pos: {x: 500, y: 500}, layer: 1 },
      'node-pool-control': { type: 'NodePool', label: 'Control Nodes', pos: {x: 500, y: 200}, layer: 1 }
    };
    
    const allNodes = { ...baseNodes };
    this.transientServices.forEach(s => {
      if (this.activeTransients.has(s.id)) {
        allNodes[s.id] = { type: s.type, label: s.label, pos: s.pos, layer: s.layer };
      }
    });
    
    const metrics = {};
    Object.keys(allNodes).forEach(id => {
      const base = this.baseMetrics[id] || this.transientServices.find(s => s.id === id);
      if (!base || !this.currentState[id]) return;
      
      const state = this.currentState[id];
      let status = 'Running';
      
      if (state.failUntil > this.time) {
        status = Math.random() > 0.5 ? 'Failed' : 'Unhealthy';
      } else if (id === 'ext-stripe-api') {
        status = 'Healthy';
      } else if (id === 'helm-release-payments') {
        status = 'Deployed';
      } else if (id.startsWith('cronjob-') || id.startsWith('job-')) {
        status = state.cpu > 50 ? 'Running' : 'Completed';
      }
      
      metrics[id] = {
        status,
        cpu: Math.round(this.generateCPU(id, base)),
        replicas: this.generateReplicas(id, base)
      };
    });
    
    const layerMap = {};
    Object.keys(allNodes).forEach(id => {
      if (!metrics[id]) return;
      const node = allNodes[id];
      const layer = node.layer;
      if (!layerMap[layer]) layerMap[layer] = { nodes: [], edges: [] };
      layerMap[layer].nodes.push({ id, ...node, metrics: metrics[id] });
    });
    
    // Dynamic edges based on active services
    if (metrics['pod-checkout-ui'] && metrics['pod-payment-svc']) {
      layerMap[6].edges.push({
        source: 'pod-checkout-ui',
        target: 'pod-payment-svc',
        metrics: { rps: Math.floor(800 + Math.random() * 800), color: '#007acc' }
      });
    }
    
    if (metrics['pod-payment-svc'] && metrics['ext-stripe-api']) {
      layerMap[6].edges.push({
        source: 'pod-payment-svc',
        target: 'ext-stripe-api',
        metrics: { rps: Math.floor(200 + Math.random() * 400), color: '#28a745' }
      });
    }
    
    // Add edges for transient services
    if (metrics['pod-redis'] && metrics['pod-payment-svc']) {
      layerMap[6].edges.push({
        source: 'pod-payment-svc',
        target: 'pod-redis',
        metrics: { rps: Math.floor(400 + Math.random() * 600), color: '#dc3545' }
      });
    }
    
    if (metrics['pod-analytics'] && metrics['pod-checkout-ui']) {
      layerMap[6].edges.push({
        source: 'pod-checkout-ui',
        target: 'pod-analytics',
        metrics: { rps: Math.floor(300 + Math.random() * 500), color: '#ffc107' }
      });
    }
    
    if (metrics['pod-websocket'] && metrics['pod-notification']) {
      layerMap[6].edges.push({
        source: 'pod-websocket',
        target: 'pod-notification',
        metrics: { rps: Math.floor(200 + Math.random() * 400), color: '#17a2b8' }
      });
    }
    
    return {
      timestamp: Date.now(),
      config: { layer_gap: 100, canvas_size: 1000 },
      layers: [
        { id: 'L6-EndUserApp', index: 6, nodes: layerMap[6]?.nodes || [], edges: layerMap[6]?.edges || [] },
        { id: 'L5-Observability', index: 5, nodes: layerMap[5]?.nodes || [], edges: layerMap[5]?.edges || [] },
        { id: 'L4-AppDefinition', index: 4, nodes: layerMap[4]?.nodes || [], edges: layerMap[4]?.edges || [] },
        { id: 'L3-Orchestration', index: 3, nodes: layerMap[3]?.nodes || [], edges: layerMap[3]?.edges || [] },
        { id: 'L2-Runtime', index: 2, nodes: layerMap[2]?.nodes || [], edges: layerMap[2]?.edges || [] },
        { id: 'L1-Provisioning', index: 1, nodes: layerMap[1]?.nodes || [], edges: layerMap[1]?.edges || [] }
      ]
    };
  }
}

const simulator = new ClusterSimulator();

const LAYER_NAMES = {
  1: "Provisioning", 2: "Runtime", 3: "Orchestration",
  4: "App Definition", 5: "Observability", 6: "End User App"
};

const getNodeColor = (node) => {
  if (node.metrics.status === "Failed") return "#dc3545";
  if (node.metrics.cpu > 80) return "#ffc107";
  return "#28a745";
};

const getNodeRadius = (node) => {
  return 8 + Math.min(node.metrics.replicas * 2, 40); // Larger, more visible size changes
};

const MetroKubeApp = () => {
  const containerRef = useRef(null);
  const [selectedNode, setSelectedNode] = useState(null);
  const [clickPosition, setClickPosition] = useState({ x: 0, y: 0 });
  const [transform, setTransform] = useState({ k: 0.7, x: 100, y: 100 });
  const [rotation, setRotation] = useState({ x: 60, z: -45 });
  const [activeLayer, setActiveLayer] = useState(null);
  const [isRotating, setIsRotating] = useState(false);
  const [rotationStart, setRotationStart] = useState({ x: 0, y: 0 });
  const [clusterData, setClusterData] = useState(simulator.getData());
  const infoBoxRef = useRef(null);

  useEffect(() => {
    const interval = setInterval(() => {
      simulator.tick();
      setClusterData(simulator.getData());
    }, 1000); // Update every 1 second for more visible changes
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;
    const zoom = d3.zoom()
      .scaleExtent([0.3, 3])
      .filter((e) => !e.shiftKey && !isRotating)
      .on('zoom', (e) => {
        if (!e.sourceEvent || (!e.sourceEvent.shiftKey && !isRotating)) {
          setTransform({ k: e.transform.k, x: e.transform.x, y: e.transform.y });
        }
      });
    d3.select(containerRef.current).call(zoom);
    d3.select(containerRef.current).call(zoom.transform, d3.zoomIdentity.translate(100, 100).scale(0.7));
  }, [isRotating]);

  const handleMouseDown = (e) => {
    if (e.shiftKey) {
      setIsRotating(true);
      setRotationStart({ x: e.clientX, y: e.clientY });
      e.preventDefault();
    }
  };

  const handleMouseMove = (e) => {
    if (isRotating && e.shiftKey) {
      const dx = e.clientX - rotationStart.x;
      const dy = e.clientY - rotationStart.y;
      setRotation(prev => ({
        x: Math.max(0, Math.min(90, prev.x + dy * 0.3)),
        z: prev.z + dx * 0.3
      }));
      setRotationStart({ x: e.clientX, y: e.clientY });
      e.preventDefault();
    }
  };

  const handleMouseUp = () => setIsRotating(false);

  useEffect(() => {
    window.addEventListener('mouseup', handleMouseUp);
    return () => window.removeEventListener('mouseup', handleMouseUp);
  }, []);

  const handleNodeClick = (node, e) => {
    e.stopPropagation();
    setSelectedNode(node);
    setClickPosition({ x: e.clientX, y: e.clientY });
  };

  const handleBackgroundClick = (e) => {
    if (infoBoxRef.current && !infoBoxRef.current.contains(e.target)) {
      setSelectedNode(null);
    }
  };

  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        backgroundColor: '#0a0e27',
        overflow: 'hidden',
        position: 'relative',
        fontFamily: 'system-ui, sans-serif'
      }}
      onMouseMove={handleMouseMove}
      onClick={handleBackgroundClick}
    >
      <div style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        padding: '20px',
        background: 'linear-gradient(180deg, rgba(0,0,0,0.8) 0%, rgba(0,0,0,0) 100%)',
        zIndex: 1000,
        color: '#fff',
        display: 'flex',
        justifyContent: 'space-between',
        pointerEvents: 'auto'
      }}>
        <h1 style={{ margin: 0, fontSize: '24px', fontWeight: '300' }}>
          MetroKube
          <span style={{ marginLeft: '15px', fontSize: '14px', color: '#888' }}>
            Kubernetes Cluster Visualization
          </span>
        </h1>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button onClick={() => setActiveLayer(null)} style={{
            padding: '6px 12px',
            backgroundColor: activeLayer === null ? '#007acc' : 'rgba(255,255,255,0.1)',
            color: '#fff',
            border: '1px solid rgba(255,255,255,0.2)',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '12px'
          }}>All</button>
          {clusterData.layers.map(layer => (
            <button key={layer.id} onClick={() => setActiveLayer(layer.index)} style={{
              padding: '6px 12px',
              backgroundColor: activeLayer === layer.index ? '#007acc' : 'rgba(255,255,255,0.1)',
              color: '#fff',
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '12px'
            }}>L{layer.index}</button>
          ))}
        </div>
      </div>

      <div style={{
        position: 'absolute',
        bottom: '20px',
        left: '20px',
        backgroundColor: 'rgba(0,0,0,0.7)',
        color: '#fff',
        padding: '15px',
        borderRadius: '8px',
        fontSize: '13px',
        zIndex: 1000,
        pointerEvents: 'auto'
      }}>
        <div><strong>Controls:</strong></div>
        <div>• Scroll to zoom</div>
        <div>• Drag to pan</div>
        <div>• <strong>Shift + Drag</strong> to rotate</div>
        <div>• <strong>Click nodes</strong> for details</div>
      </div>

      {selectedNode && (
        <div ref={infoBoxRef} onClick={(e) => e.stopPropagation()} style={{
          position: 'fixed',
          left: `${clickPosition.x + 15}px`,
          top: `${clickPosition.y + 15}px`,
          backgroundColor: 'rgba(0,0,0,0.95)',
          color: '#fff',
          padding: '16px',
          borderRadius: '8px',
          fontSize: '13px',
          pointerEvents: 'auto',
          zIndex: 10000,
          minWidth: '250px',
          border: '2px solid rgba(255,255,255,0.3)'
        }}>
          <div style={{ fontWeight: 'bold', fontSize: '16px', marginBottom: '10px' }}>
            {selectedNode.label}
          </div>
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.2)', paddingTop: '8px' }}>
            <div style={{ color: '#aaa', fontSize: '11px' }}>Type</div>
            <div style={{ marginBottom: '8px' }}>{selectedNode.type}</div>
            <div style={{ color: '#aaa', fontSize: '11px' }}>Status</div>
            <div style={{ marginBottom: '8px', color: getNodeColor(selectedNode), fontWeight: 'bold' }}>
              {selectedNode.metrics.status}
            </div>
            <div style={{ color: '#aaa', fontSize: '11px' }}>CPU</div>
            <div style={{ marginBottom: '8px' }}>
              {selectedNode.metrics.cpu}%
              <div style={{
                width: '100%',
                height: '6px',
                backgroundColor: 'rgba(255,255,255,0.1)',
                borderRadius: '3px',
                marginTop: '4px',
                overflow: 'hidden'
              }}>
                <div style={{
                  width: `${selectedNode.metrics.cpu}%`,
                  height: '100%',
                  backgroundColor: getNodeColor(selectedNode)
                }} />
              </div>
            </div>
            <div style={{ color: '#aaa', fontSize: '11px' }}>Replicas</div>
            <div>{selectedNode.metrics.replicas}</div>
          </div>
        </div>
      )}

      <div ref={containerRef} onMouseDown={handleMouseDown} style={{
        width: '100%',
        height: '100%',
        cursor: isRotating ? 'grabbing' : 'grab',
        perspective: '2000px'
      }}>
        <div style={{
          transformStyle: 'preserve-3d',
          transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.k}) rotateX(${rotation.x}deg) rotateZ(${rotation.z}deg)`,
          position: 'relative',
          width: '1000px',
          height: '1000px',
          transformOrigin: 'center'
        }}>
          {[...clusterData.layers].reverse().map(layer => {
            const isActive = activeLayer === null || activeLayer === layer.index;
            const opacity = activeLayer === null ? 1 : (isActive ? 1 : 0.2);
            const zOffset = (layer.index - 1) * 100;
            
            return (
              <div key={layer.id} style={{
                position: 'absolute',
                transform: `translateZ(${zOffset}px)`,
                transformStyle: 'preserve-3d',
                width: '1000px',
                height: '1000px',
                opacity,
                transition: 'opacity 0.3s'
              }}>
                <svg width="1000" height="1000" style={{ overflow: 'visible', position: 'absolute', pointerEvents: 'none' }}>
                  <rect x="0" y="0" width="1000" height="1000"
                    fill={`hsl(${layer.index * 40}, 50%, 50%)`}
                    opacity="0.1"
                    stroke={`hsl(${layer.index * 40}, 70%, 60%)`}
                    strokeWidth="2" />
                  <text x="20" y="30" fill="#fff" fontSize="16" fontWeight="bold">
                    L{layer.index}: {LAYER_NAMES[layer.index]}
                  </text>
                  {layer.edges.map((edge, i) => {
                    const src = layer.nodes.find(n => n.id === edge.source);
                    const tgt = layer.nodes.find(n => n.id === edge.target);
                    if (!src || !tgt) return null;
                    const width = Math.max(2, Math.min(8, edge.metrics.rps / 150));
                    return <line key={i} x1={src.pos.x} y1={src.pos.y} x2={tgt.pos.x} y2={tgt.pos.y}
                      stroke={edge.metrics.color} strokeWidth={width} opacity="0.8">
                      <animate attributeName="stroke-width" 
                        values={`${width};${width + 1};${width}`} 
                        dur="2s" repeatCount="indefinite" />
                    </line>;
                  })}
                </svg>
                {layer.nodes.map(node => {
                  const r = getNodeRadius(node);
                  const isSelected = selectedNode?.id === node.id;
                  return (
                    <div key={node.id} style={{
                      position: 'absolute',
                      left: `${node.pos.x - r}px`,
                      top: `${node.pos.y - r}px`,
                      width: `${r * 2}px`,
                      height: `${r * 2}px`,
                      borderRadius: '50%',
                      backgroundColor: getNodeColor(node),
                      border: isSelected ? '3px solid #fff' : '2px solid #fff',
                      pointerEvents: 'none',
                      transition: 'all 0.5s ease', // Smooth transitions
                      boxShadow: isSelected ? '0 0 20px rgba(255,255,255,0.8)' : 
                                 node.metrics.cpu > 80 ? '0 0 15px rgba(255,193,7,0.6)' : 
                                 'none'
                    }} />
                  );
                })}
                {layer.nodes.map(node => {
                  const r = getNodeRadius(node);
                  return (
                    <div key={`l-${node.id}`} style={{
                      position: 'absolute',
                      left: `${node.pos.x}px`,
                      top: `${node.pos.y - r - 20}px`,
                      transform: 'translateX(-50%)',
                      color: '#fff',
                      fontSize: '12px',
                      whiteSpace: 'nowrap',
                      pointerEvents: 'none',
                      textShadow: '1px 1px 2px rgba(0,0,0,0.8)'
                    }}>{node.label}</div>
                  );
                })}
              </div>
            );
          })}
          
          {[...clusterData.layers].reverse().map(layer => {
            const zOffset = (layer.index - 1) * 100;
            return layer.nodes.map(node => {
              const r = getNodeRadius(node);
              return (
                <div key={`i-${node.id}`} onClick={(e) => handleNodeClick(node, e)} style={{
                  position: 'absolute',
                  left: `${node.pos.x - r}px`,
                  top: `${node.pos.y - r}px`,
                  width: `${r * 2}px`,
                  height: `${r * 2}px`,
                  borderRadius: '50%',
                  cursor: 'pointer',
                  pointerEvents: 'auto',
                  transform: `translateZ(${zOffset}px)`,
                  transformStyle: 'preserve-3d'
                }} />
              );
            });
          })}
        </div>
      </div>
    </div>
  );
};

export default MetroKubeApp;