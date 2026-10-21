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

const EYE_LIMIT_X     = 0.25
const EYE_LIMIT_Y     = 0.35
const EYE_SENSITIVITY = 0.5

// Resting expression, and how far the arms drop from the bind A-pose (radians)
const HAPPY    = 0.6
const ARM_DROP = 0.75

// Speech RMS sits around 0.05–0.25; this maps it onto a visible mouth range
const MOUTH_GAIN      = 4

// ─── Avatar loader ────────────────────────────────────────────────────────────
// GLB contract: bones Spine > Neck > Head, Eye_L / Eye_R (UpperArm_L / UpperArm_R optional);
// shape keys aa ih ou ee oh blink (happy optional).

function AvatarModel({ onLoad }: { onLoad: (scene: THREE.Group) => void }) {
  const sceneRef = useRef<THREE.Group | null>(null)

  useEffect(() => {
    new GLTFLoader().load(
      "/avatar.glb",
      (gltf) => {
        sceneRef.current?.add(gltf.scene)
        onLoad(gltf.scene)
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

// Turn a bone about a world axis, whatever its parent's orientation
function rotateAboutWorldAxis(bone: THREE.Object3D, axis: THREE.Vector3, angle: number) {
  const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion())
  const turn = new THREE.Quaternion().setFromAxisAngle(axis, angle)
  // local' = parent⁻¹ · turn · parent · local, so world' = turn · world
  bone.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent))
}

// Bones keep their rest pose; offsets are applied on top about world axes
// (the rig's own bone axes are arbitrary): local = parent⁻¹ · offset · parent · rest
function applyOffset(bone: THREE.Object3D, rest: THREE.Quaternion, offset: THREE.Euler, q: THREE.Quaternion, p: THREE.Quaternion) {
  bone.parent!.getWorldQuaternion(p)
  q.setFromEuler(offset)
  bone.quaternion.copy(p).invert().multiply(q).multiply(p).multiply(rest)
}

// ─── Scene ────────────────────────────────────────────────────────────────────

function Scene({ amplitude }: { amplitude: number }) {
  const amplitudeRef = useRef(0)
  const loadedRef = useRef(false)
  const morphMeshesRef = useRef<THREE.Mesh[]>([])
  const clockRef  = useRef(new THREE.Clock())
  const mouseRef  = useRef(new THREE.Vector2(0, 0))
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const tRef      = useRef(0)

  // Reusable vectors — never allocated inside the frame loop
  const eyeCenterRef = useRef(new THREE.Vector3())
  const tempVecRef   = useRef(new THREE.Vector3())
  const tempQuatRef  = useRef(new THREE.Quaternion())
  const parentQuatRef = useRef(new THREE.Quaternion())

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

  // Lip-sync
  const speakPhaseRef   = useRef(0)
  const mouthOpenRef    = useRef(0)
  const activeVisemeRef = useRef<(typeof VISEME_SHAPES)[number]>("aa")

  // Blink
  const blinkTimerRef        = useRef(0)
  const blinkStateRef        = useRef<"open" | "closing" | "opening">("open")
  const blinkValueRef        = useRef(0)
  const nextBlinkIntervalRef = useRef(3 + Math.random() * 3)

  const handleLoad = useCallback((scene: THREE.Group) => {
    headRef.current     = scene.getObjectByName("Head")  ?? null
    leftEyeRef.current  = scene.getObjectByName("Eye_L") ?? null
    rightEyeRef.current = scene.getObjectByName("Eye_R") ?? null
    neckRef.current     = scene.getObjectByName("Neck")  ?? null
    spineRef.current    = scene.getObjectByName("Spine") ?? null

    // Arms down to the sides: the avatar's left arm is on +X, so it drops with a negative turn about Z
    scene.updateMatrixWorld(true)
    const leftArm  = scene.getObjectByName("UpperArm_L")
    const rightArm = scene.getObjectByName("UpperArm_R")
    if (leftArm)  rotateAboutWorldAxis(leftArm,  new THREE.Vector3(0, 0, 1), -ARM_DROP)
    if (rightArm) rotateAboutWorldAxis(rightArm, new THREE.Vector3(0, 0, 1),  ARM_DROP)

    for (const bone of [leftEyeRef.current, rightEyeRef.current, neckRef.current, spineRef.current]) {
      if (bone) restRef.current.set(bone, bone.quaternion.clone())
    }

    const meshes: THREE.Mesh[] = []
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh && o.morphTargetDictionary) meshes.push(o)
    })
    morphMeshesRef.current = meshes
    setShape(meshes, "happy", HAPPY)
    loadedRef.current = true
  }, [])

  useEffect(() => {
  amplitudeRef.current = amplitude
}, [amplitude])

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      mouseRef.current.set(
        (e.clientX / window.innerWidth) * 2 - 1,
        -(e.clientY / window.innerHeight) * 2 + 1
      )
    }
    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0]
      if (!touch) return
      mouseRef.current.set(
        (touch.clientX / window.innerWidth) * 2 - 1,
        -(touch.clientY / window.innerHeight) * 2 + 1
      )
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

  useFrame(() => {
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
      cameraRef.current.position.set(eyeCenter.x, eyeCenter.y + CAMERA_Y_OFFSET, CAMERA_Z)
      cameraRef.current.lookAt(eyeCenter.x, eyeCenter.y + LOOK_Y_OFFSET, 0)
    }

    // ── Eye tracking ──────────────────────────────────────────────────────
    // The avatar faces the camera (+Z): +X pitches down, +Y turns toward the viewer's right
    const targetRotX = THREE.MathUtils.clamp(-mouseRef.current.y * EYE_SENSITIVITY, -EYE_LIMIT_X, EYE_LIMIT_X)
    const targetRotY = THREE.MathUtils.clamp( mouseRef.current.x * EYE_SENSITIVITY, -EYE_LIMIT_Y, EYE_LIMIT_Y)

    const rest = restRef.current
    const q    = tempQuatRef.current
    const p    = parentQuatRef.current
    const eyeOffset = eyeOffsetRef.current
    eyeOffset.x = THREE.MathUtils.lerp(eyeOffset.x, targetRotX, 0.1)
    eyeOffset.y = THREE.MathUtils.lerp(eyeOffset.y, targetRotY, 0.1)
    if (leftEyeRef.current)  applyOffset(leftEyeRef.current,  rest.get(leftEyeRef.current)!,  eyeOffset, q, p)
    if (rightEyeRef.current) applyOffset(rightEyeRef.current, rest.get(rightEyeRef.current)!, eyeOffset, q, p)

    // ── Neck follow ───────────────────────────────────────────────────────
    if (neckRef.current) {
      const headTargetY = THREE.MathUtils.clamp(mouseRef.current.x * 0.15, -0.2, 0.2)
      const headTargetX = THREE.MathUtils.clamp(-mouseRef.current.y * 0.08, -0.1, 0.1)
      const neckOffset = neckOffsetRef.current
      neckOffset.y = THREE.MathUtils.lerp(neckOffset.y, headTargetY, 0.04)
      neckOffset.x = THREE.MathUtils.lerp(neckOffset.x, headTargetX + Math.sin(t * 0.25) * 0.012, 0.04)
      neckOffset.z = THREE.MathUtils.lerp(neckOffset.z, Math.sin(t * 0.4) * 0.02, 0.04)
      applyOffset(neckRef.current, rest.get(neckRef.current)!, neckOffset, q, p)
    }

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
    setShape(morphMeshes, "blink", blinkValueRef.current)

    // ── Idle sway ─────────────────────────────────────────────────────────
    if (spineRef.current) {
      spineOffsetRef.current.z = Math.sin(t * 0.3) * 0.008
      applyOffset(spineRef.current, rest.get(spineRef.current)!, spineOffsetRef.current, q, p)
    }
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