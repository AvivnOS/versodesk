/**
 * Offline Web Audio synthesizer: 7 keystroke profiles (with distinct delete feedback + volume)
 * + 7 procedural ADHD-tuned ambient focus soundscapes (with volume).
 */
export class TypewriterAudio {
    constructor(initialProfile = "mechanical", initialAmbient = "off", initialAmbientVol = 0.55, initialTypingVol = 0.7) {
        this.ctx = null;
        this.profiles = ["mechanical", "thock", "cream", "wood", "bubble", "typewriter", "muted"];
        this.profile = this.profiles.includes(initialProfile) ? initialProfile : "mechanical";
        this.ambientProfiles = ["off", "pink", "brown", "rain", "warm", "vinyl", "alpha"];
        this.ambient = this.ambientProfiles.includes(initialAmbient) ? initialAmbient : "off";
        this.ambientVolume = Math.max(0, Math.min(1, Number(initialAmbientVol) ?? 0.55));
        this.typingVolume = Math.max(0, Math.min(1, Number(initialTypingVol) ?? 0.7));
        this.ambientNodes = [];
        this.ambientGain = null;
    }

    init() {
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) this.ctx = new AudioCtx();
        }
        if (this.ctx && this.ctx.state === "suspended") {
            this.ctx.resume();
        }
    }

    setProfile(profile) {
        if (this.profiles.includes(profile)) this.profile = profile;
        return this.profile;
    }

    cycleProfile() {
        const idx = (this.profiles.indexOf(this.profile) + 1) % this.profiles.length;
        this.profile = this.profiles[idx];
        return this.profile;
    }

    getLabel() {
        const labels = {
            mechanical: "סאונד: מכני",
            thock: "סאונד: Thock רך",
            cream: "סאונד: Cream חלבי",
            wood: "סאונד: עץ רך",
            bubble: "סאונד: בועה רכה",
            typewriter: "סאונד: מכונת כתיבה",
            muted: "סאונד: מושתק"
        };
        return labels[this.profile] || labels.mechanical;
    }

    setTypingVolume(vol) {
        this.typingVolume = Math.max(0, Math.min(1, Number(vol)));
    }

    setAmbientVolume(vol) {
        this.ambientVolume = Math.max(0, Math.min(1, Number(vol)));
        if (this.ambientGain && this.ctx) {
            const baseMap = { brown: 0.24, pink: 0.11, rain: 0.12, warm: 0.08, vinyl: 0.14, alpha: 0.08 };
            const base = baseMap[this.ambient] || 0.12;
            this.ambientGain.gain.setTargetAtTime(base * this.ambientVolume, this.ctx.currentTime, 0.05);
        }
    }

    cycleAmbient() {
        const idx = (this.ambientProfiles.indexOf(this.ambient) + 1) % this.ambientProfiles.length;
        this.setAmbient(this.ambientProfiles[idx]);
        return this.ambient;
    }

    getAmbientLabel() {
        const labels = {
            off: "רקע: כבוי",
            pink: "רקע: רעש ורוד (ADHD)",
            brown: "רקע: רעש חום",
            rain: "רקע: גשם רך",
            warm: "רקע: המהום חם",
            vinyl: "רקע: תקליט חם",
            alpha: "רקע: גלי אלפא 10Hz"
        };
        return labels[this.ambient] || labels.off;
    }

    stopAmbient() {
        for (const node of this.ambientNodes) {
            try { node.stop?.(); } catch {}
            try { node.disconnect(); } catch {}
        }
        this.ambientNodes = [];
        if (this.ambientGain) {
            try { this.ambientGain.disconnect(); } catch {}
            this.ambientGain = null;
        }
    }

    setAmbient(mode) {
        this.ambient = this.ambientProfiles.includes(mode) ? mode : "off";
        this.stopAmbient();
        if (this.ambient === "off") return;
        this.init();
        if (!this.ctx) return;

        const now = this.ctx.currentTime;
        const master = this.ctx.createGain();
        master.gain.setValueAtTime(0.0001, now);
        master.connect(this.ctx.destination);
        this.ambientGain = master;

        if (this.ambient === "pink" || this.ambient === "rain" || this.ambient === "brown" || this.ambient === "vinyl") {
            const len = this.ctx.sampleRate * 4;
            const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
            const data = buf.getChannelData(0);
            let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, lastOut = 0;
            for (let i = 0; i < len; i++) {
                const white = Math.random() * 2 - 1;
                if (this.ambient === "brown") {
                    lastOut = (lastOut + 0.02 * white) / 1.02;
                    data[i] = lastOut * 3.2;
                } else if (this.ambient === "pink" || this.ambient === "vinyl") {
                    b0 = 0.99886 * b0 + white * 0.0555179;
                    b1 = 0.99332 * b1 + white * 0.0750759;
                    b2 = 0.96900 * b2 + white * 0.1538520;
                    b3 = 0.86650 * b3 + white * 0.3104856;
                    b4 = 0.55000 * b4 + white * 0.5329522;
                    b5 = -0.7616 * b5 - white * 0.0168980;
                    let sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
                    b6 = white * 0.115926;
                    if (this.ambient === "vinyl" && Math.random() < 0.0006) {
                        sample += (Math.random() * 2 - 1) * 0.35;
                    }
                    data[i] = sample;
                } else {
                    data[i] = white * 0.45;
                }
            }
            const src = this.ctx.createBufferSource();
            src.buffer = buf;
            src.loop = true;

            const filter = this.ctx.createBiquadFilter();
            if (this.ambient === "rain") {
                filter.type = "bandpass";
                filter.frequency.setValueAtTime(1150, now);
                filter.Q.setValueAtTime(0.7, now);
                const lfo = this.ctx.createOscillator();
                const lfoGain = this.ctx.createGain();
                lfo.frequency.setValueAtTime(0.18, now);
                lfoGain.gain.setValueAtTime(280, now);
                lfo.connect(lfoGain);
                lfoGain.connect(filter.frequency);
                lfo.start(now);
                this.ambientNodes.push(lfo, lfoGain);
                master.gain.linearRampToValueAtTime(0.12 * this.ambientVolume, now + 0.6);
            } else if (this.ambient === "brown") {
                filter.type = "lowpass";
                filter.frequency.setValueAtTime(320, now);
                master.gain.linearRampToValueAtTime(0.24 * this.ambientVolume, now + 0.6);
            } else if (this.ambient === "vinyl") {
                filter.type = "lowpass";
                filter.frequency.setValueAtTime(1400, now);
                master.gain.linearRampToValueAtTime(0.14 * this.ambientVolume, now + 0.6);
            } else {
                filter.type = "lowpass";
                filter.frequency.setValueAtTime(1800, now);
                master.gain.linearRampToValueAtTime(0.11 * this.ambientVolume, now + 0.6);
            }
            src.connect(filter);
            filter.connect(master);
            src.start(now);
            this.ambientNodes.push(src, filter);
            return;
        }

        if (this.ambient === "warm" || this.ambient === "alpha") {
            const filter = this.ctx.createBiquadFilter();
            filter.type = "lowpass";
            filter.frequency.setValueAtTime(280, now);
            filter.connect(master);
            if (this.ambient === "alpha") {
                const merger = this.ctx.createChannelMerger(2);
                const oscL = this.ctx.createOscillator();
                const oscR = this.ctx.createOscillator();
                oscL.type = "sine";
                oscR.type = "sine";
                oscL.frequency.setValueAtTime(200, now);
                oscR.frequency.setValueAtTime(210, now);
                oscL.connect(merger, 0, 0);
                oscR.connect(merger, 0, 1);
                merger.connect(filter);
                oscL.start(now);
                oscR.start(now);
                this.ambientNodes.push(oscL, oscR, merger, filter);
            } else {
                for (const freq of [110, 164.81]) {
                    const osc = this.ctx.createOscillator();
                    osc.type = "sine";
                    osc.frequency.setValueAtTime(freq, now);
                    osc.connect(filter);
                    osc.start(now);
                    this.ambientNodes.push(osc);
                }
                this.ambientNodes.push(filter);
            }
            master.gain.linearRampToValueAtTime(0.08 * this.ambientVolume, now + 0.8);
        }
    }

    playKey(key) {
        if (this.profile === "muted" || this.typingVolume <= 0) return;
        this.init();
        if (!this.ctx) return;

        const now = this.ctx.currentTime;
        if (key === "Enter") {
            this.playCarriageReturn(now);
        } else if (key === " ") {
            this.playSpacebar(now);
        } else if (key === "Backspace" || key === "Delete") {
            this.playDelete(now);
        } else {
            this.playClick(now);
        }
    }

    playDelete(now) {
        const v = this.typingVolume;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(145, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.05);
        gain.gain.setValueAtTime(0.16 * v, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.05);
    }

    playClick(now) {
        const v = this.typingVolume;
        if (this.profile === "bubble") {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = "sine";
            const base = 330 + Math.random() * 50;
            osc.frequency.setValueAtTime(base, now);
            osc.frequency.exponentialRampToValueAtTime(base * 1.65, now + 0.028);
            gain.gain.setValueAtTime(0.14 * v, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now);
            osc.stop(now + 0.032);
            return;
        }
        if (this.profile === "wood") {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = "sine";
            const base = 270 + Math.random() * 35;
            osc.frequency.setValueAtTime(base, now);
            osc.frequency.exponentialRampToValueAtTime(120, now + 0.035);
            gain.gain.setValueAtTime(0.2 * v, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now);
            osc.stop(now + 0.035);
            return;
        }
        if (this.profile === "thock" || this.profile === "cream") {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = this.profile === "cream" ? "triangle" : "sine";
            const base = (this.profile === "cream" ? 210 : 155) + Math.random() * 30;
            osc.frequency.setValueAtTime(base, now);
            osc.frequency.exponentialRampToValueAtTime(this.profile === "cream" ? 78 : 55, now + 0.042);
            gain.gain.setValueAtTime((this.profile === "cream" ? 0.14 : 0.18) * v, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now);
            osc.stop(now + 0.042);
            return;
        }

        const dur = this.profile === "typewriter" ? 0.024 : 0.03;
        const bufferSize = Math.floor(this.ctx.sampleRate * dur);
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = "bandpass";
        const freq = this.profile === "typewriter" ? 1650 + Math.random() * 320 : 880 + Math.random() * 220;
        filter.frequency.setValueAtTime(freq, now);
        filter.Q.setValueAtTime(this.profile === "typewriter" ? 4.8 : 3.6, now);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime((this.profile === "typewriter" ? 0.24 : 0.2) * v, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        noise.start(now);
    }

    playSpacebar(now) {
        const v = this.typingVolume;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(this.profile === "thock" ? 110 : 140, now);
        osc.frequency.exponentialRampToValueAtTime(38, now + 0.055);
        gain.gain.setValueAtTime(0.18 * v, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.055);
    }

    playCarriageReturn(now) {
        const v = this.typingVolume;
        this.playClick(now);
        if (this.profile === "thock" || this.profile === "cream" || this.profile === "wood") return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(1320, now + 0.02);
        gain.gain.setValueAtTime(0.1 * v, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + 0.02);
        osc.stop(now + 0.28);
    }

    playChime() {
        if (this.profile === "muted" || this.typingVolume <= 0) return;
        this.init();
        if (!this.ctx) return;
        const v = this.typingVolume;
        const now = this.ctx.currentTime;
        [523.25, 659.25, 783.99].forEach((freq, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(freq, now + idx * 0.11);
            gain.gain.setValueAtTime(0.16 * v, now + idx * 0.11);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.38);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now + idx * 0.11);
            osc.stop(now + idx * 0.11 + 0.38);
        });
    }
}
