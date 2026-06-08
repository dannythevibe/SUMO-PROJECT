import React, { useState, useEffect } from 'react';
import { Activity, Car, Clock, ShieldAlert } from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend
} from 'recharts';

export default function App() {
  // Traffic Simulation State
  const [phase, setPhase] = useState('NS'); // 'NS' or 'EW'
  const [phaseColor, setPhaseColor] = useState('green'); // 'green' or 'yellow'
  const [timeInPhase, setTimeInPhase] = useState(0);
  const [queueNS, setQueueNS] = useState(0);
  const [queueEW, setQueueEW] = useState(0);
  const [totalPassed, setTotalPassed] = useState(0);
  const [history, setHistory] = useState([]);
  const [avgWait, setAvgWait] = useState(0);
  const [cumulativeWait, setCumulativeWait] = useState(0);
  const [connected, setConnected] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);

  // WebSocket Connection
  useEffect(() => {
    if (!isSimulating) return;

    const ws = new WebSocket('ws://localhost:8000/ws/simulation');

    ws.onopen = () => {
      setConnected(true);
      console.log('Connected to simulation API');
    };

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.status === 'completed') {
        setIsSimulating(false);
        return;
      }

      setQueueNS(data.queueNS);
      setQueueEW(data.queueEW);
      setPhase(data.phase);
      setPhaseColor(data.phaseColor);
      setTimeInPhase(data.timeInPhase);
      setTotalPassed(data.totalPassed);
      setCumulativeWait(data.cumWait);
      setAvgWait(data.totalPassed > 0 ? (data.cumWait / data.totalPassed).toFixed(2) : 0);

      setHistory(prev => {
        const next = [...prev, { time: prev.length, queueNS: data.queueNS, queueEW: data.queueEW }];
        if (next.length > 50) next.shift(); // Keep last 50 data points
        return next;
      });
    };

    ws.onclose = () => {
      setConnected(false);
      setIsSimulating(false);
      console.log('Disconnected from simulation API');
    };

    return () => {
      ws.close();
    };
  }, [isSimulating]);

  return (
    <div className="min-h-screen bg-slate-950 p-6 font-sans text-slate-100">
      
      {/* Header */}
      <div className="mb-8 border-b border-blue-900/50 pb-6 flex justify-between items-end">
        <div>
          <h1 className="text-4xl font-bold bg-gradient-to-r from-blue-400 to-indigo-400 bg-clip-text text-transparent">
            AI Traffic Optimization Dashboard
          </h1>
          <p className="text-slate-400 mt-2 flex items-center gap-2">
            <Activity size={18} className={connected ? "text-blue-400 animate-pulse" : "text-slate-500"} />
            {connected ? "Connected to Backend API" : "Disconnected from API"}
          </p>
        </div>
        <button 
          onClick={() => setIsSimulating(!isSimulating)}
          className={`px-6 py-2 rounded-lg font-semibold transition-all shadow-lg ${isSimulating ? 'bg-rose-500 hover:bg-rose-600 shadow-rose-500/20' : 'bg-emerald-500 hover:bg-emerald-600 shadow-emerald-500/20'}`}
        >
          {isSimulating ? 'Stop Simulation' : 'Start Simulation'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Column: Intersection Viewer */}
        <div className="lg:col-span-1 space-y-8">
          <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-6 backdrop-blur-xl shadow-xl">
            <h2 className="text-xl font-semibold mb-6 text-slate-200">Smart Intersection</h2>
            
            <div className="relative w-full aspect-square bg-slate-800/50 rounded-xl overflow-hidden border border-slate-700 flex items-center justify-center">
              
              {/* Roads */}
              <div className="absolute w-full h-16 bg-slate-950/80"></div>
              <div className="absolute h-full w-16 bg-slate-950/80"></div>

              {/* Road markings */}
              <div className="absolute w-full border-t border-dashed border-slate-600"></div>
              <div className="absolute h-full border-l border-dashed border-slate-600"></div>

              {/* Traffic Lights */}
              {/* North */}
              <div className={`absolute top-4 w-4 h-4 rounded-full shadow-[0_0_15px_rgba(0,0,0,0.5)] transition-colors duration-300 ${phase === 'NS' ? (phaseColor === 'green' ? 'bg-emerald-400 shadow-emerald-400/50' : 'bg-yellow-400 shadow-yellow-400/50') : 'bg-rose-500 shadow-rose-500/50'}`}></div>
              {/* South */}
              <div className={`absolute bottom-4 w-4 h-4 rounded-full shadow-[0_0_15px_rgba(0,0,0,0.5)] transition-colors duration-300 ${phase === 'NS' ? (phaseColor === 'green' ? 'bg-emerald-400 shadow-emerald-400/50' : 'bg-yellow-400 shadow-yellow-400/50') : 'bg-rose-500 shadow-rose-500/50'}`}></div>
              {/* East */}
              <div className={`absolute right-4 w-4 h-4 rounded-full shadow-[0_0_15px_rgba(0,0,0,0.5)] transition-colors duration-300 ${phase === 'EW' ? (phaseColor === 'green' ? 'bg-emerald-400 shadow-emerald-400/50' : 'bg-yellow-400 shadow-yellow-400/50') : 'bg-rose-500 shadow-rose-500/50'}`}></div>
              {/* West */}
              <div className={`absolute left-4 w-4 h-4 rounded-full shadow-[0_0_15px_rgba(0,0,0,0.5)] transition-colors duration-300 ${phase === 'EW' ? (phaseColor === 'green' ? 'bg-emerald-400 shadow-emerald-400/50' : 'bg-yellow-400 shadow-yellow-400/50') : 'bg-rose-500 shadow-rose-500/50'}`}></div>

              {/* Cars indicator (dots) */}
              <div className="absolute top-1/4 left-1/2 -translate-x-1/2 flex flex-col gap-1">
                {Array.from({length: Math.min(queueNS, 5)}).map((_, i) => (
                   <div key={`n-${i}`} className="w-3 h-4 bg-yellow-400/80 rounded-sm shadow-[0_0_8px_rgba(250,204,21,0.5)]"></div>
                ))}
              </div>
              <div className="absolute left-1/4 top-1/2 -translate-y-1/2 flex gap-1">
                {Array.from({length: Math.min(queueEW, 5)}).map((_, i) => (
                   <div key={`w-${i}`} className="w-4 h-3 bg-yellow-400/80 rounded-sm shadow-[0_0_8px_rgba(250,204,21,0.5)]"></div>
                ))}
              </div>
              
            </div>
            
            <div className="mt-6 p-4 rounded-lg bg-blue-950/30 border border-blue-900/50 flex justify-between items-center">
              <div>
                <p className="text-sm text-slate-400">Current Phase</p>
                <p className="text-xl font-bold text-blue-400">{phase === 'NS' ? 'North-South' : 'East-West'}</p>
              </div>
              <div className="text-right">
                <p className="text-sm text-slate-400">Time in Phase</p>
                <p className="text-xl font-mono text-slate-200">{timeInPhase}s</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Metrics & Charts */}
        <div className="lg:col-span-2 space-y-8">
          
          {/* Top Metric Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-6 backdrop-blur-xl shadow-xl">
              <div className="flex items-center gap-4 mb-4">
                <div className="p-3 bg-emerald-500/20 rounded-lg">
                  <Car className="text-emerald-400" size={24} />
                </div>
                <h3 className="text-slate-400 font-medium">Total Vehicles Passed</h3>
              </div>
              <p className="text-4xl font-bold text-slate-100">{totalPassed}</p>
            </div>

            <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-6 backdrop-blur-xl shadow-xl">
              <div className="flex items-center gap-4 mb-4">
                <div className="p-3 bg-indigo-500/20 rounded-lg">
                  <Clock className="text-indigo-400" size={24} />
                </div>
                <h3 className="text-slate-400 font-medium">Avg Waiting Time</h3>
              </div>
              <p className="text-4xl font-bold text-slate-100">{avgWait} <span className="text-lg text-slate-500 font-normal">sec</span></p>
            </div>

            <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-6 backdrop-blur-xl shadow-xl">
              <div className="flex items-center gap-4 mb-4">
                <div className="p-3 bg-rose-500/20 rounded-lg">
                  <ShieldAlert className="text-rose-400" size={24} />
                </div>
                <h3 className="text-slate-400 font-medium">Current Queue (Total)</h3>
              </div>
              <p className="text-4xl font-bold text-slate-100">{queueNS + queueEW} <span className="text-lg text-slate-500 font-normal">cars</span></p>
            </div>
          </div>

          {/* Chart Section */}
          <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-6 backdrop-blur-xl shadow-xl">
            <h3 className="text-xl font-semibold mb-6 text-slate-200">Real-Time Queue Length</h3>
            <div className="h-[400px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis dataKey="time" stroke="#475569" tick={{fill: '#94a3b8'}} />
                  <YAxis stroke="#475569" tick={{fill: '#94a3b8'}} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', borderRadius: '8px' }}
                    itemStyle={{ color: '#f1f5f9' }}
                  />
                  <Legend wrapperStyle={{ paddingTop: '20px' }} />
                  <Line 
                    type="monotone" 
                    dataKey="queueNS" 
                    name="North-South Queue" 
                    stroke="#38bdf8" 
                    strokeWidth={3} 
                    dot={false}
                    activeDot={{ r: 6 }} 
                  />
                  <Line 
                    type="monotone" 
                    dataKey="queueEW" 
                    name="East-West Queue" 
                    stroke="#818cf8" 
                    strokeWidth={3} 
                    dot={false}
                    activeDot={{ r: 6 }} 
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
