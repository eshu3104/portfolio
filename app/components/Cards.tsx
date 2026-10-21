"use client"
import { useState } from "react"
import { OtherItem } from "../lib/types"
import { motion, AnimatePresence } from "framer-motion"
import type { Transition } from "framer-motion"

export default function Cards({ items }: { items: OtherItem[] }) {
  const [selected, setSelected] = useState<OtherItem | null>(null)

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.map((item, i) => (
          <motion.div
            key={item.id}
            onClick={() => setSelected(item)}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4, delay: i * 0.07, ease: "easeOut" } as Transition}
            whileHover={{ y: -3, transition: { duration: 0.2 } as Transition }}
            className="cursor-pointer border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm hover:shadow-md hover:border-gray-300 dark:hover:border-gray-500 transition-all"
          >
            <p className="font-semibold text-sm text-gray-900 dark:text-gray-100">{item.title}</p>
            {item.subtitle && <p className="text-xs text-gray-600 dark:text-gray-300 mt-0.5">{item.subtitle}</p>}
            {item.date && <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{item.date}</p>}
          </motion.div>
        ))}
      </div>

      <AnimatePresence>
        {selected && (
          <motion.div
            className="fixed inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 } as Transition}
            onClick={() => setSelected(null)}
          >
            <motion.div
              className="bg-white dark:bg-gray-900 rounded-2xl p-6 max-w-lg w-full max-h-[80vh] overflow-y-auto shadow-xl"
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.25, ease: "easeOut" } as Transition}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-start mb-4">
                <div>
                  <p className="font-semibold text-base text-gray-900 dark:text-gray-100">{selected.title}</p>
                  {selected.subtitle && <p className="text-sm text-gray-600 dark:text-gray-300">{selected.subtitle}</p>}
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    {[selected.date, selected.location].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <button onClick={() => setSelected(null)} className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 text-xl">✕</button>
              </div>
              <ul className="space-y-2 text-sm text-gray-600 dark:text-gray-300 list-disc list-inside">
                {selected.highlights.map((h, i) => <li key={i}>{h}</li>)}
              </ul>
              {selected.tags.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-4">
                  {selected.tags.map((tag) => (
                    <span key={tag} className="bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-200 text-xs px-2 py-1 rounded-full">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              {selected.url && (
                <a
                  href={selected.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-5 inline-flex items-center justify-center rounded-full border border-gray-900 dark:border-gray-100 px-4 py-2 text-sm font-medium text-gray-900 dark:text-gray-100 hover:bg-gray-900 hover:text-white dark:hover:bg-gray-100 dark:hover:text-gray-900 transition-colors"
                >
                  View
                </a>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}