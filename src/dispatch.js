export function auctionBid(task, r) {
    const distance = Math.abs(r.gx-task.pickX)+Math.abs(r.gy-task.pickY);
    const discount = task.priority==='urgent' && r.battery>50 ? 20 : 0;
    return distance*2 + ((100-r.battery)/10)*2.2 + (r.tasksCompleted || 0)*1.4 - discount;
}

export function pickRobot(strategy, task, idles) {
    if (!idles.length) return null;

    switch (strategy) {
        case 'nearest': {
            // 1. NEAREST-ROBOT: Greedy Manhattan distance
            let best = null, minD = Infinity;
            for (const r of idles) {
                const d = Math.abs(r.gx - task.pickX) + Math.abs(r.gy - task.pickY);
                if (d < minD) {
                    minD = d;
                    best = r;
                }
            }
            return best;
        }

        case 'battery': {
            // 2. BATTERY-AWARE: Distance weighted by inverse state-of-charge squared
            let best = null, minCost = Infinity;
            for (const r of idles) {
                const d = Math.abs(r.gx - task.pickX) + Math.abs(r.gy - task.pickY);
                const depletion = Math.pow((100 - r.battery) / 100, 2);
                const lowBattPen = r.battery < 35 ? 75 : 0;
                const cost = d * (1.0 + 3.0 * depletion) + lowBattPen;
                if (cost < minCost) {
                    minCost = cost;
                    best = r;
                }
            }
            return best;
        }

        case 'priority': {
            // 3. PRIORITY-AWARE: Strict Urgent preemption & readiness pairing
            const isUrgent = task.priority === 'urgent';
            let best = null, bestScore = Infinity;
            for (const r of idles) {
                const d = Math.abs(r.gx - task.pickX) + Math.abs(r.gy - task.pickY);
                let score;
                if (isUrgent) {
                    const battBonus = (r.battery - 50) * 0.4;
                    score = d * 1.5 - battBonus;
                    if (r.battery < 35) score += 120;
                } else {
                    score = d + (r.battery > 85 ? 10 : 0);
                }
                if (score < bestScore) {
                    bestScore = score;
                    best = r;
                }
            }
            return best;
        }

        case 'auction': {
            // 4. AUCTION-BASED: Contract Net Protocol market bidding
            let winner = null, lowestBid = Infinity;
            for (const r of idles) {
                const bid = auctionBid(task,r);
                if (bid < lowestBid) {
                    lowestBid = bid;
                    winner = r;
                }
            }
            return winner;
        }

        default:
            return idles[0];
    }
}

export function prioritize(strategy, orders) {
    if (strategy === 'priority' || strategy === 'auction')
        orders.sort((a,b) => Number(b.priority==='urgent') - Number(a.priority==='urgent') || a.createdAt-b.createdAt);
    return orders;
}

// Dispatch-only model. Every trial replays the same arrivals on an empty grid.
export function trial(strategy, seed=42, seconds=180, includeHistory=false) {
    let state = seed;
    const random = () => (state = (Math.imul(1664525,state)+1013904223)>>>0)/4294967296;
    const fleet = [90,72,84,65].map((battery,i)=>({
        battery, gx:i*3, gy:0, tasksCompleted:0, until:0
    }));
    const queue = [];
    const history = includeHistory ? [{ t: 0, y: 0 }] : null;
    let idle = 0;
    for (let t=0;t<seconds;t++) {
        if (t%4===0) queue.push({createdAt:t, pickX:Math.floor(random()*12),
            pickY:Math.floor(random()*12), priority:random()<0.3?'urgent':'normal'});
        let completedThisTick = false;
        for (const robot of fleet) {
            if (t && robot.until===t) {
                robot.tasksCompleted++;
                robot.gx=6;
                robot.gy=0;
                completedThisTick = true;
            }
        }
        if (includeHistory && completedThisTick) {
            const done = fleet.reduce((sum,r)=>sum+r.tasksCompleted,0);
            history.push({ t, y: done });
        }
        prioritize(strategy,queue);
        while (queue.length) {
            const order = queue[0];
            const robot = pickRobot(strategy,order,fleet.filter(r=>r.until<=t && r.battery>22));
            if (!robot) break;
            queue.shift();
            const distance = Math.abs(robot.gx-order.pickX)+Math.abs(robot.gy-order.pickY)
                +Math.abs(order.pickX-6)+order.pickY;
            robot.until=t+distance+2;
            robot.battery-=distance*0.12;
        }
        idle+=fleet.filter(r=>r.until<=t).length;
    }
    const tasks=fleet.reduce((sum,r)=>sum+r.tasksCompleted+Number(r.until===seconds),0);
    if (includeHistory) history.push({ t: seconds, y: tasks });
    const out = {strategy,seed,seconds,tasks,throughput:60*tasks/seconds,idle:100*idle/(seconds*fleet.length)};
    if (includeHistory) out.history = history;
    return out;
}

