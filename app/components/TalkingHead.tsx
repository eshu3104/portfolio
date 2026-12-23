"use client"

import { useEffect, useRef, useCallback } from "react"
import * as THREE from "three"
import { Canvas, useFrame } from "@react-three/fiber"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"
import { PerspectiveCamera } from "@react-three/drei"


// ─── Types ────────────────────────────────────────────────────────────────────

interface TalkingHeadProps {
  /** 0.0 → 1.0 real-time amplitude from WebAudio, drives lip sync */
  amplitude: number
  /** Optional className for the canvas wrapper */
  className?: string
}

// ─── Constants ────────────────────────────────────────────────────────────────

const VISEME_SHAPES = ["aa", "ih", "ou", "ee", "oh"] as const

const CAMERA_Z        = 1.65
const CAMERA_Y_OFFSET = 0.0
const LOOK_Y_OFFSET   = -0.02
// While a gesture plays the camera eases back, sideways (toward a raised hand, +X) and down
// (toward hands held low), over `ramp` seconds, so the hands stay in frame
const GESTURE_CAMERA: Record<string, { pull: number; shiftX: number; dropY: number; ramp: number }> = {
  Wave:     { pull: 0.2,  shiftX: 0.05, dropY: 0,    ramp: 0.45 },
  SixSeven: { pull: 0.28, shiftX: 0,    dropY: 0.04, ramp: 0.8 },
}
// The "6-7" gesture plays after this many seconds with no speech (or since the last gesture)
const SIX_SEVEN_IDLE_S = 67

// Arm length relative to the GLB's, in every clip
const ARM_SCALE = 0.65

const EYE_LIMIT_X     = 0.12
const EYE_LIMIT_Y     = 0.18
const EYE_SENSITIVITY = 0.3

// Resting expression: a soft smile, lids just low enough to touch the iris (no white above it)
const HAPPY    = 0.3
const LID_REST = 0.12

// Speech RMS sits around 0.05–0.25; this maps it onto a visible mouth range
const MOUTH_GAIN      = 4

// Optional animation clips in the GLB: "Rest" (base pose), "Wave" (once on load) and "SixSeven"
// (after SIX_SEVEN_IDLE_S of idle). A "<Clip>Face" shape key is eased in and out over FACE_RAMP_S.
const FACE_RAMP_S = 0.45

// ─── Avatar loader ────────────────────────────────────────────────────────────
// GLB contract: bones Spine > Neck > Head, Eye_L / Eye_R; shape keys aa ih ou ee oh blink
// (happy, Rest / Wave / SixSeven clips and <Clip>Face keys optional).

function AvatarModel({ onLoad }: { onLoad: (scene: THREE.Group, clips: THREE.AnimationClip[]) => void }) {
  const sceneRef = useRef<THREE.Group | null>(null)

  useEffect(() => {
    new GLTFLoader().load(
      "/avatar.glb",
      (gltf) => {
        sceneRef.current?.add(gltf.scene)
        onLoad(gltf.scene, gltf.animations)
      },
      undefined,
      (err) => console.error("Avatar load error:", err)
    )
  }, [onLoad])

  return <group ref={sceneRef} />
}

// Set a shape key on every mesh that has it, so lashes, teeth and tongue follow the face
function setShape(meshes: THREE.Mesh[], name: string, value: number) {
  for (const mesh of meshes) {
    const i = mesh.morphTargetDictionary![name]
    if (i !== undefined) mesh.morphTargetInfluences![i] = value
  }
}

// Turn a bone from its current (clip or rest) pose about world axes
// (the rig's own bone axes are arbitrary): local = parent⁻¹ · offset · parent · base
function applyOffset(bone: THREE.Object3D, offset: THREE.Euler, q: THREE.Quaternion, p: THREE.Quaternion, base: THREE.Quaternion) {
  base.copy(bone.quaternion)
  bone.parent!.getWorldQuaternion(p)
  q.setFromEuler(offset)
  bone.quaternion.copy(p).invert().multiply(q).multiply(p).multiply(base)
}

// Ease a gesture's face key or camera move in and out over its first and last `ramp` seconds
function easeInOut(time: number, duration: number, ramp: number) {
  return THREE.MathUtils.smoothstep(time, 0, ramp) * (1 - THREE.MathUtils.smoothstep(time, duration - ramp, duration))
}

// ─── Scene ────────────────────────────────────────────────────────────────────

function Scene({ amplitude }: { amplitude: number }) {
  const amplitudeRef = useRef(0)
  const loadedRef = useRef(false)
  const morphMeshesRef = useRef<THREE.Mesh[]>([])
  const clockRef  = useRef(new THREE.Clock())
  const mouseRef  = useRef(new THREE.Vector2(0, 0))   // gaze target, relative to the eyes on screen
  const pointerRef = useRef<{ x: number; y: number } | null>(null)   // last cursor/touch, client px
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const tRef      = useRef(0)

  // Reusable vectors — never allocated inside the frame loop
  const eyeCenterRef = useRef(new THREE.Vector3())
  const tempVecRef   = useRef(new THREE.Vector3())
  const tempQuatRef  = useRef(new THREE.Quaternion())
  const parentQuatRef = useRef(new THREE.Quaternion())
  const baseQuatRef   = useRef(new THREE.Quaternion())

  // Cached bone refs, their rest rotations, and the offsets animated on top
  const headRef     = useRef<THREE.Object3D | null>(null)
  const leftEyeRef  = useRef<THREE.Object3D | null>(null)
  const rightEyeRef = useRef<THREE.Object3D | null>(null)
  const neckRef     = useRef<THREE.Object3D | null>(null)
  const spineRef    = useRef<THREE.Object3D | null>(null)
  const restRef     = useRef(new Map<THREE.Object3D, THREE.Quaternion>())
  const eyeOffsetRef   = useRef(new THREE.Euler())
  const neckOffsetRef  = useRef(new THREE.Euler())
  const spineOffsetRef = useRef(new THREE.Euler())

  // Clips: Rest underneath, the wave once on load, the 6-7 after a long idle
  const mixerRef        = useRef<THREE.AnimationMixer | null>(null)
  const restActionRef   = useRef<THREE.AnimationAction | null>(null)
  const sixSevenRef     = useRef<THREE.AnimationAction | null>(null)
  const gestureRef      = useRef<THREE.AnimationAction | null>(null)
  const gestureFadeRef  = useRef(1)
  const idleSinceRef    = useRef(0)
  const cameraPullRef   = useRef(0)
  const cameraShiftRef  = useRef(0)
  const cameraDropRef   = useRef(0)
  const reduceMotionRef = useRef(false)

  // Lip-sync
  const speakPhaseRef   = useRef(0)
  const mouthOpenRef    = useRef(0)
  const activeVisemeRef = useRef<(typeof VISEME_SHAPES)[number]>("aa")

  // Blink
  const blinkTimerRef        = useRef(0)
  const blinkStateRef        = useRef<"open" | "closing" | "opening">("open")
  const blinkValueRef        = useRef(0)
  const nextBlinkIntervalRef = useRef(3 + Math.random() * 3)

  const handleLoad = useCallback((scene: THREE.Group, clips: THREE.AnimationClip[]) => {
    headRef.current     = scene.getObjectByName("Head")  ?? null
    leftEyeRef.current  = scene.getObjectByName("Eye_L") ?? null
    rightEyeRef.current = scene.getObjectByName("Eye_R") ?? null
    neckRef.current     = scene.getObjectByName("Neck")  ?? null
    spineRef.current    = scene.getObjectByName("Spine") ?? null

    for (const bone of [leftEyeRef.current, rightEyeRef.current, neckRef.current, spineRef.current]) {
      if (bone) restRef.current.set(bone, bone.quaternion.clone())
    }

    // The arm segments' lengths are their bones' positions, which every clip sets
    for (const track of clips.flatMap((c) => c.tracks)) {
      if (/^Arm(Upper|Lower)[12]_[LR]\.position$/.test(track.name)) track.values = track.values.map((v) => v * ARM_SCALE)
    }

    const restClip = clips.find((c) => c.name === "Rest")
    if (restClip) {
      const mixer = new THREE.AnimationMixer(scene)
      // Gestures play once and hold their last frame (the rest pose) until stopped
      const gesture = (name: string) => {
        const clip = clips.find((c) => c.name === name)
        if (!clip || reduceMotionRef.current) return null
        const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1)
        action.clampWhenFinished = true
        return action
      }
      restActionRef.current = mixer.clipAction(restClip).play()
      sixSevenRef.current = gesture("SixSeven")
      gestureRef.current = gesture("Wave")?.play() ?? null
      mixerRef.current = mixer
    }

    const meshes: THREE.Mesh[] = []
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      if (o.morphTargetDictionary) meshes.push(o)
      // Unlit eyes: the texture has its own highlight, and the scene lights add mismatched moving ones
      if (o.name.startsWith("Eyeball")) o.material = new THREE.MeshBasicMaterial({ map: o.material.map })
      // The shirt draws over skin up to ~3 mm in front of it, which bent arms push through the sleeves
      if (o.name.startsWith("Top")) Object.assign(o.material, { polygonOffset: true, polygonOffsetUnits: -200 })
    })
    morphMeshesRef.current = meshes
    setShape(meshes, "happy", HAPPY)
    loadedRef.current = true
  }, [])

  useEffect(() => {
  amplitudeRef.current = amplitude
}, [amplitude])

  useEffect(() => {
    reduceMotionRef.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches
  }, [])

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => { pointerRef.current = { x: e.clientX, y: e.clientY } }
    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0]
      if (touch) pointerRef.current = { x: touch.clientX, y: touch.clientY }
    }

    // Default eyes slightly down on mobile (toward the input)
    mouseRef.current.set(0, -0.2)

    window.addEventListener("mousemove", onMouseMove)
    window.addEventListener("touchmove", onTouchMove, { passive: true })
    return () => {
      window.removeEventListener("mousemove", onMouseMove)
      window.removeEventListener("touchmove", onTouchMove)
    }
  }, [])

  useFrame((state) => {
    if (!loadedRef.current) return
    const morphMeshes = morphMeshesRef.current

    const delta = clockRef.current.getDelta()
    tRef.current += delta
    const t = tRef.current

    // ── Eye center ────────────────────────────────────────────────────────
    const eyeCenter = eyeCenterRef.current
    if (leftEyeRef.current && rightEyeRef.current) {
      leftEyeRef.current.getWorldPosition(eyeCenter)
      rightEyeRef.current.getWorldPosition(tempVecRef.current)
      eyeCenter.add(tempVecRef.current).multiplyScalar(0.5)
    } else if (headRef.current) {
      headRef.current.getWorldPosition(eyeCenter)
    } else {
      eyeCenter.set(0, 1.9, 0)
    }

    // ── Camera ────────────────────────────────────────────────────────────
    if (cameraRef.current) {
      const camX = eyeCenter.x + cameraShiftRef.current
      const camY = eyeCenter.y - cameraDropRef.current
      cameraRef.current.position.set(camX, camY + CAMERA_Y_OFFSET, CAMERA_Z + cameraPullRef.current)
      cameraRef.current.lookAt(camX, camY + LOOK_Y_OFFSET, 0)

      // Gaze target = cursor relative to where the eyes are on screen (not the window centre),
      // so he looks straight out when the cursor is on his face
      const pointer = pointerRef.current
      if (pointer) {
        const rect = state.gl.domElement.getBoundingClientRect()
        const eyes = tempVecRef.current.copy(eyeCenter).project(cameraRef.current)
        mouseRef.current.set(
          (pointer.x - (rect.left + (eyes.x + 1) / 2 * rect.width)) / (window.innerWidth / 2),
          -(pointer.y - (rect.top + (1 - eyes.y) / 2 * rect.height)) / (window.innerHeight / 2)
        )
      }
    }

    const q    = tempQuatRef.current
    const p    = parentQuatRef.current
    const base = baseQuatRef.current

    // Procedural bones restart from rest each frame; clips (if any) then overwrite them
    for (const [bone, restQuat] of restRef.current) bone.quaternion.copy(restQuat)

    // ── Clips: wave on load, 6-7 after SIX_SEVEN_IDLE_S without speech ────
    const speaking = amplitudeRef.current > 0.01
    if (speaking) idleSinceRef.current = t
    let faceWeight = 0
    cameraPullRef.current = cameraShiftRef.current = cameraDropRef.current = 0

    const gesture = gestureRef.current
    if (gesture) {
      const clip = gesture.getClip()
      // Never over speech: the 6-7 fades out over ~0.3 s once he starts talking (the wave always finishes)
      if (gestureFadeRef.current < 1 || (speaking && clip.name !== "Wave")) {
        gestureFadeRef.current = Math.max(0, gestureFadeRef.current - delta / 0.3)
      }
      if (gesture.time >= clip.duration || gestureFadeRef.current === 0) {
        gesture.stop()
        setShape(morphMeshes, clip.name + "Face", 0)
        gestureRef.current = null
        idleSinceRef.current = t
      } else {
        faceWeight = easeInOut(gesture.time, clip.duration, FACE_RAMP_S) * gestureFadeRef.current
        setShape(morphMeshes, clip.name + "Face", faceWeight)
        gesture.setEffectiveWeight(gestureFadeRef.current)
        const camera = GESTURE_CAMERA[clip.name]
        if (camera) {
          const cameraWeight = easeInOut(gesture.time, clip.duration, camera.ramp) * gestureFadeRef.current
          cameraPullRef.current  = cameraWeight * camera.pull
          cameraShiftRef.current = cameraWeight * camera.shiftX
          cameraDropRef.current  = cameraWeight * camera.dropY
        }
      }
    } else if (sixSevenRef.current && t - idleSinceRef.current >= SIX_SEVEN_IDLE_S) {
      gestureRef.current = sixSevenRef.current.reset().play()
      gestureFadeRef.current = 1
    }
    restActionRef.current?.setEffectiveWeight(gestureRef.current ? 1 - gestureFadeRef.current : 1)
    mixerRef.current?.update(delta)

    setShape(morphMeshes, "happy", HAPPY * (1 - faceWeight))

    // ── Breathing and idle sway (parents first, so children see this frame's pose) ──
    if (spineRef.current) {
      spineOffsetRef.current.x = Math.sin(t * 1.6) * 0.01
      spineOffsetRef.current.z = Math.sin(t * 0.3) * 0.008
      applyOffset(spineRef.current, spineOffsetRef.current, q, p, base)
    }

    // ── Neck follow ───────────────────────────────────────────────────────
    if (neckRef.current) {
      const headTargetY = THREE.MathUtils.clamp(mouseRef.current.x * 0.1, -0.12, 0.12)
      const headTargetX = THREE.MathUtils.clamp(-mouseRef.current.y * 0.05, -0.06, 0.06)
      const neckOffset = neckOffsetRef.current
      neckOffset.y = THREE.MathUtils.lerp(neckOffset.y, headTargetY, 0.04)
      neckOffset.x = THREE.MathUtils.lerp(neckOffset.x, headTargetX + Math.sin(t * 0.25) * 0.012, 0.04)
      neckOffset.z = THREE.MathUtils.lerp(neckOffset.z, Math.sin(t * 0.4) * 0.02, 0.04)
      applyOffset(neckRef.current, neckOffset, q, p, base)
    }

    // ── Eye tracking ──────────────────────────────────────────────────────
    // The avatar faces the camera (+Z): +X pitches down, +Y turns toward the viewer's right
    const targetRotX = THREE.MathUtils.clamp(-mouseRef.current.y * EYE_SENSITIVITY, -EYE_LIMIT_X, EYE_LIMIT_X)
    const targetRotY = THREE.MathUtils.clamp( mouseRef.current.x * EYE_SENSITIVITY, -EYE_LIMIT_Y, EYE_LIMIT_Y)

    const eyeOffset = eyeOffsetRef.current
    eyeOffset.x = THREE.MathUtils.lerp(eyeOffset.x, targetRotX, 0.1)
    eyeOffset.y = THREE.MathUtils.lerp(eyeOffset.y, targetRotY, 0.1)
    if (leftEyeRef.current)  applyOffset(leftEyeRef.current,  eyeOffset, q, p, base)
    if (rightEyeRef.current) applyOffset(rightEyeRef.current, eyeOffset, q, p, base)

    // ── Lip-sync (amplitude-driven) ───────────────────────────────────────
    {
      const isSpeaking = amplitudeRef.current > 0.01

      if (isSpeaking) {
        // Drive mouth open directly from real audio amplitude
        mouthOpenRef.current = THREE.MathUtils.lerp(mouthOpenRef.current, Math.min(1, amplitudeRef.current * MOUTH_GAIN), 0.4)


        // Cycle visemes in sync with amplitude rhythm
        speakPhaseRef.current += delta * 8.5
        const idx = Math.floor(speakPhaseRef.current * 0.6) % VISEME_SHAPES.length
        const nextViseme = VISEME_SHAPES[idx]
        if (nextViseme !== activeVisemeRef.current) {
          setShape(morphMeshes, activeVisemeRef.current, 0)
          activeVisemeRef.current = nextViseme
        }
        setShape(morphMeshes, activeVisemeRef.current, mouthOpenRef.current)
      } else if (mouthOpenRef.current > 0.001) {
        // Decay mouth closed when no audio
        mouthOpenRef.current *= 0.82
        setShape(morphMeshes, activeVisemeRef.current, mouthOpenRef.current)
        if (mouthOpenRef.current <= 0.001) {
          setShape(morphMeshes, activeVisemeRef.current, 0)
          mouthOpenRef.current = 0
        }
      }
    }

    // ── Blinking ──────────────────────────────────────────────────────────
    blinkTimerRef.current += delta
    if (blinkStateRef.current === "open" && blinkTimerRef.current > nextBlinkIntervalRef.current) {
      blinkStateRef.current = "closing"
      blinkTimerRef.current = 0
      nextBlinkIntervalRef.current = 3 + Math.random() * 3
    }
    if (blinkStateRef.current === "closing") {
      blinkValueRef.current = Math.min(1, blinkValueRef.current + delta * 14)
      if (blinkValueRef.current >= 1) blinkStateRef.current = "opening"
    } else if (blinkStateRef.current === "opening") {
      blinkValueRef.current = Math.max(0, blinkValueRef.current - delta * 10)
      if (blinkValueRef.current <= 0) {
        blinkValueRef.current = 0
        blinkStateRef.current = "open"
        blinkTimerRef.current = 0
      }
    }
    setShape(morphMeshes, "blink", LID_REST + (1 - LID_REST) * blinkValueRef.current)
  })

  return (
    <>
      <PerspectiveCamera
        makeDefault
        ref={cameraRef}
        position={[0, 2.6, 2.0]}
        fov={18}
        near={0.01}
        far={10}
      />
      <ambientLight intensity={0.6} />
      <directionalLight position={[1, 2, 2]} intensity={1.2} castShadow />
      <directionalLight position={[-1, 0, 1]} intensity={0.4} color="#c4b5fd" />
      <AvatarModel onLoad={handleLoad} />
    </>
  )
}

// ─── Public component ─────────────────────────────────────────────────────────

export default function TalkingHead({ amplitude, className = "" }: TalkingHeadProps) {
  return (
    <div className={`relative w-40 h-56 sm:w-44 sm:h-60 rounded-2xl overflow-hidden ${className}`}>
      <Canvas
        gl={{ antialias: true, alpha: true }}
        style={{ background: "transparent" }}
      >
        <Scene amplitude={amplitude} />
      </Canvas>
    </div>
  )
}