import React, { useState, useRef } from 'react'
import { Paperclip, FileText, X } from 'lucide-react'
import {
  acceptFiles,
  attachmentType,
  maxBytes,
  maxFiles,
  invalidFiles,
  unreadable,
} from '../shared/attachments'
import { t, num } from './i18n'

function read(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () =>
      resolve({
        name: file.name,
        size: file.size,
        data: reader.result.split(',')[1],
      })
    reader.onerror = () => reject(Error(unreadable))
    reader.readAsDataURL(file)
  })
}
export function useAttachments(enabled, setError) {
  const input = useRef(null)
  const [files, setFiles] = useState([])
  const [reading, setReading] = useState(false)
  const [drag, setDrag] = useState(false)
  const revision = useRef(0)
  function reset() {
    revision.current++
    setFiles([])
    setReading(false)
    setDrag(false)
  }
  async function add(batch) {
    if (!enabled || reading || !batch.length) return
    if (
      batch.length + files.length > maxFiles ||
      [...files, ...batch].reduce((sum, f) => sum + f.size, 0) > maxBytes ||
      batch.some((f) => !attachmentType(f.name) || !f.size)
    )
      return setError(invalidFiles)
    if (
      batch.some(
        (f) => attachmentType(f.name) === 'text/plain' && f.size > 131072,
      )
    )
      return setError('Text workflows must be UTF-8 and under 128 KB each.')
    const id = ++revision.current
    setReading(true)
    setError('')
    try {
      const added = await Promise.all(batch.map(read))
      if (id === revision.current) setFiles((prev) => [...prev, ...added])
    } catch {
      if (id === revision.current) setError(unreadable)
    } finally {
      if (id === revision.current) setReading(false)
    }
  }
  const handlers = {
    onDragOver: (e) => {
      if (e.dataTransfer.types.includes('Files')) {
        e.preventDefault()
        if (enabled) setDrag(true)
      }
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false)
    },
    onDrop: (e) => {
      e.preventDefault()
      setDrag(false)
      add([...e.dataTransfer.files])
    },
    onPaste: (e) => {
      if (e.clipboardData.files.length) {
        e.preventDefault()
        add([...e.clipboardData.files])
      }
    },
  }
  const picker = (
    <>
      <input
        type="file"
        hidden
        ref={input}
        multiple
        accept={acceptFiles}
        onChange={(e) => {
          add([...e.target.files])
          e.target.value = ''
        }}
      />
      <button
        type="button"
        className="attach"
        title={t(invalidFiles)}
        aria-label={t('Attach files or images')}
        disabled={!enabled || reading || files.length === maxFiles}
        onClick={() => input.current.click()}
      >
        <Paperclip size={17} />
      </button>
    </>
  )
  const tray = (drag || reading || files.length > 0) && (
    <div className="attachment-tray">
      <div>
        {files.map(({ name, data, size }, i) => (
          <div className="attachment" key={i}>
            {attachmentType(name).startsWith('image/') ? (
              <img
                src={'data:' + attachmentType(name) + ';base64,' + data}
                alt=""
              />
            ) : (
              <FileText size={20} />
            )}
            <span>
              <bdi title={name}>{name}</bdi>
              <small>
                {num(Math.ceil(size / 1024))} {t('KB')}
              </small>
            </span>
            <button
              type="button"
              aria-label={t('Remove {name}', { name })}
              onClick={() => setFiles(files.filter((_, j) => j !== i))}
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
      <small role="status">
        {drag
          ? t('Drop files here')
          : reading
            ? t('Reading files…')
            : t(
                'Sent to OpenAI with this message. History saves filenames only.',
              )}
      </small>
    </div>
  )
  return { picker, tray, files, reading, reset, handlers, drag }
}
export function SentFiles({ files }) {
  return files?.map(({ name }, i) => (
    <span className="sent-file" key={i}>
      <FileText size={14} />
      <bdi>{name}</bdi>
    </span>
  ))
}
