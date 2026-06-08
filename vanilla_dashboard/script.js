// --- State & Connection ---
let ws = null;
let isConnected = false;
let globalTime = 0; // For chart X-axis

let phase = 'NS';
let timeInPhase = 0;
let queueNS = 0;
let queueEW = 0;
let totalPassed = 0;
let cumulativeWait = 0;

// --- DOM Elements ---
const btnStart = document.getElementById('btn-start');
const statusDot = document.getElementById('connection-status-dot');
const statusText = document.getElementById('connection-status-text');

const valTotal = document.getElementById('val-total');
const valAvgWait = document.getElementById('val-avg-wait');
const valQNs = document.getElementById('val-q-ns');
const valQEw = document.getElementById('val-q-ew');

const badgePhase = document.getElementById('badge-phase');
const badgeTime = document.getElementById('badge-time');

const lightN = document.getElementById('light-n');
const lightS = document.getElementById('light-s');
const lightE = document.getElementById('light-e');
const lightW = document.getElementById('light-w');

const queueNsContainer = document.getElementById('queue-ns');
const queueEwContainer = document.getElementById('queue-ew');
const logTableBody = document.getElementById('log-table-body');

// --- Chart Setup (Premium Gradient) ---
const ctx = document.getElementById('queueChart').getContext('2d');
const gradientPurple = ctx.createLinearGradient(0, 0, 0, 300);
gradientPurple.addColorStop(0, 'rgba(139, 92, 246, 0.4)');
gradientPurple.addColorStop(1, 'rgba(139, 92, 246, 0.0)');

const gradientLime = ctx.createLinearGradient(0, 0, 0, 300);
gradientLime.addColorStop(0, 'rgba(163, 230, 53, 0.4)');
gradientLime.addColorStop(1, 'rgba(163, 230, 53, 0.0)');

const queueChart = new Chart(ctx, {
    type: 'line',
    data: {
        labels: [],
        datasets: [
            { 
                label: 'NS Queue', 
                data: [], 
                borderColor: '#8b5cf6', // accent-purple
                backgroundColor: gradientPurple,
                fill: true,
                tension: 0.4, 
                borderWidth: 2, 
                pointRadius: 0 
            },
            { 
                label: 'EW Queue', 
                data: [], 
                borderColor: '#a3e635', // accent-lime
                backgroundColor: gradientLime,
                fill: true,
                tension: 0.4, 
                borderWidth: 2, 
                pointRadius: 0 
            }
        ]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 0 },
        scales: {
            x: { 
                grid: { color: 'rgba(39, 39, 58, 0.4)', drawBorder: false }, 
                ticks: { color: '#94a3b8', maxTicksLimit: 10 } 
            },
            y: { 
                grid: { color: 'rgba(39, 39, 58, 0.4)', drawBorder: false }, 
                ticks: { color: '#94a3b8' },
                beginAtZero: true
            }
        },
        plugins: { 
            legend: { labels: { color: '#f8fafc', usePointStyle: true, boxWidth: 8 } },
            tooltip: { mode: 'index', intersect: false, backgroundColor: 'rgba(18, 18, 23, 0.9)' }
        }
    }
});

// --- Logging ---
function formatTime() {
    const d = new Date();
    return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}:${d.getSeconds().toString().padStart(2, '0')}`;
}

function logEvent(action, severity = 'info') {
    const tr = document.createElement('tr');
    
    let badgeClass = severity === 'info' ? 'badge-info' : 'badge-warning';
    
    tr.innerHTML = `
        <td class="log-time">${formatTime()}</td>
        <td class="log-action">${action}</td>
        <td><span class="log-badge ${badgeClass}">${severity.toUpperCase()}</span></td>
    `;
    
    logTableBody.insertBefore(tr, logTableBody.firstChild);
    if (logTableBody.children.length > 20) {
        logTableBody.removeChild(logTableBody.lastChild);
    }
}

// --- Traffic Light Colors ---
function updateLights(phaseName, color) {
    // Reset all to red
    [lightN, lightS, lightE, lightW].forEach(l => {
        l.className = 'light-bulb light-red';
    });

    const activeColorClass = `light-${color}`;

    if (phaseName === 'NS') {
        lightN.className = `light-bulb ${activeColorClass}`;
        lightS.className = `light-bulb ${activeColorClass}`;
    } else {
        lightE.className = `light-bulb ${activeColorClass}`;
        lightW.className = `light-bulb ${activeColorClass}`;
    }
}

// --- Main UI Update ---
function updateUI() {
    // Cards
    valTotal.innerText = totalPassed;
    valAvgWait.innerText = totalPassed > 0 ? (cumulativeWait / totalPassed).toFixed(1) : '0.0';
    valQNs.innerText = queueNS;
    valQEw.innerText = queueEW;

    // Badges
    badgePhase.innerText = phase + " Phase";
    badgeTime.innerText = timeInPhase + "s";

    // Intersection Cars (max 6 visible for UI cleanliness)
    queueNsContainer.innerHTML = '';
    for(let i = 0; i < Math.min(queueNS, 6); i++) {
        const car = document.createElement('div');
        car.className = 'car car-v';
        queueNsContainer.appendChild(car);
    }

    queueEwContainer.innerHTML = '';
    for(let i = 0; i < Math.min(queueEW, 6); i++) {
        const car = document.createElement('div');
        car.className = 'car car-h';
        queueEwContainer.appendChild(car);
    }

    // Chart
    queueChart.data.labels.push(globalTime);
    queueChart.data.datasets[0].data.push(queueNS);
    queueChart.data.datasets[1].data.push(queueEW);
    
    if (queueChart.data.labels.length > 60) {
        queueChart.data.labels.shift();
        queueChart.data.datasets[0].data.shift();
        queueChart.data.datasets[1].data.shift();
    }
    queueChart.update('none');
}

// --- Connection Engine ---
function connect() {
    if (ws) ws.close();
    
    btnStart.innerHTML = `<i class="ph ph-spinner ph-spin"></i> Connecting...`;
    btnStart.style.pointerEvents = 'none';
    
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = 'localhost:8000';
    ws = new WebSocket(`${protocol}//${host}/ws/simulation`);
    
    ws.onopen = () => {
        isConnected = true;
        statusDot.classList.add('active');
        statusText.innerText = "System Online";
        
        btnStart.classList.add('danger');
        btnStart.innerHTML = `<i class="ph ph-spinner ph-spin"></i> Initializing...`;
        
        logEvent('Connected to AI Simulation Backend', 'info');
    };
    
    ws.onmessage = (event) => {
        try {
            const data = JSON.parse(event.data);
            
            if (data.status === 'loading') {
                btnStart.innerHTML = `<i class="ph ph-spinner ph-spin"></i> ${data.message || 'Loading...'}`;
                logEvent(data.message || 'Loading...', 'info');
                return;
            }

            if (data.status === 'starting') {
                btnStart.style.pointerEvents = 'auto';
                btnStart.innerHTML = `<i class="ph ph-stop"></i> Stop Simulation`;
                logEvent(data.message || 'Simulation Started', 'info');
                return;
            }

            if (data.status === 'completed') {
                logEvent('Simulation completed.', 'info');
                disconnect();
                return;
            }

            // Detect phase changes for logs
            if (phase !== data.phase) {
                logEvent(`Traffic light switched to ${data.phase} Green`, 'warning');
            }

            queueNS = data.queueNS;
            queueEW = data.queueEW;
            phase = data.phase;
            timeInPhase = data.timeInPhase;
            totalPassed = data.totalPassed;
            cumulativeWait = data.cumWait;
            
            updateLights(data.phase, data.phaseColor);
            
            globalTime++;
            updateUI();

        } catch(e) {
            console.error("Data error", e);
        }
    };
    
    ws.onclose = () => {
        if(isConnected) logEvent('Disconnected from Backend', 'warning');
        disconnect();
    };
    
    ws.onerror = (err) => {
        logEvent('Connection Error', 'warning');
        console.error("WS Error", err);
    }
}

function disconnect() {
    isConnected = false;
    statusDot.classList.remove('active');
    statusText.innerText = "Disconnected";
    
    btnStart.classList.remove('danger');
    btnStart.style.pointerEvents = 'auto';
    btnStart.innerHTML = `<i class="ph ph-play"></i> Start Simulation`;
    
    if (ws) {
        ws.close();
        ws = null;
    }
}

// Initialize
btnStart.addEventListener('click', () => {
    if (!isConnected) connect();
    else disconnect();
});

// --- Sidebar Navigation Logic ---
const navItems = document.querySelectorAll('.nav-item');
const viewSections = document.querySelectorAll('.view-section');

navItems.forEach(item => {
    item.addEventListener('click', (e) => {
        e.preventDefault();
        
        // Remove active class from all nav items
        navItems.forEach(nav => nav.classList.remove('active'));
        
        // Add active class to clicked item
        item.classList.add('active');
        
        // Hide all views
        viewSections.forEach(view => {
            view.classList.remove('active');
            view.style.display = 'none';
        });
        
        // Show target view
        const targetId = item.getAttribute('data-target');
        const targetView = document.getElementById(targetId);
        if (targetView) {
            targetView.classList.add('active');
            targetView.style.display = 'block';
        }
    });
});

// --- View Logs Button Logic ---
const btnViewLogs = document.getElementById('btn-view-logs');
if (btnViewLogs) {
    btnViewLogs.addEventListener('click', () => {
        // Switch to dashboard view first if not there
        const dashNav = document.querySelector('[data-target="view-dashboard"]');
        if (dashNav) dashNav.click();
        
        // Scroll to logs section smoothly
        setTimeout(() => {
            const logsSection = document.getElementById('section-logs');
            if (logsSection) logsSection.scrollIntoView({ behavior: 'smooth' });
        }, 100);
    });
}

logEvent('Dashboard initialized. Awaiting connection...', 'info');
