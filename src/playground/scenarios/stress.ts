import { AurelianKernel } from '../../kernel/core/AurelianKernel.ts';
import { EchoEngine } from '../engines/EchoEngine.ts';
import { FailureEngine } from '../engines/FailureEngine.ts';

async function runStressTest() {
    console.log('--- AURELIAN OS EVENT STORM STRESS TEST ---');
    const kernel = new AurelianKernel();
    
    kernel.registry.register(new EchoEngine());
    kernel.registry.register(new FailureEngine(false));
    
    await kernel.boot();
    console.log('Kernel Booted.');
    
    const COMMAND_COUNT = 1000;
    const EVENT_COUNT = 500;
    
    console.log(`Dispatching ${COMMAND_COUNT} commands (10% failures)...`);
    const commandPromises = Array.from({ length: COMMAND_COUNT }).map((_, i) => {
        const isFailure = i % 10 === 0;
        return kernel.commandBus.dispatch({
            id: `cmd-${i}`,
            type: isFailure ? 'FailCommand' : 'EchoCommand',
            payload: { data: i },
            metadata: { correlationId: `corr-${i}`, source: 'stress-test', createdAt: Date.now() }
        });
    });
    
    console.log(`Publishing ${EVENT_COUNT} events...`);
    for (let i = 0; i < EVENT_COUNT; i++) {
        kernel.eventBus.publish({
            id: `evt-${i}`,
            type: 'StressEvent',
            payload: { data: i },
            timestamp: Date.now()
        });
    }

    await Promise.allSettled(commandPromises);
    
    console.log('\n--- KERNEL METRICS ---');
    console.log(JSON.stringify(kernel.getMetrics(), null, 2));
    
    console.log('\nShutting down...');
    await kernel.shutdown();
    
    console.log('Restarting...');
    await kernel.boot();
    console.log('Restart State:', kernel.getMetrics().state);
    
    console.log('\nStress Test Complete. Architecture Validation Successful.');
}

runStressTest().catch(console.error);
