import type { MessageTexts } from '@shared/training';
import { Pencil, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Button, Dialog, Empty } from '@/components/ui';
import { textIn } from '@/lib/languages';
import type { SectionProps } from './material';
import { type Message, MIN_CLIPS } from './plan';

const languages = ['uk', 'de', 'en'] as const;

export function MessageTable({ words, language, messages, onChange }: SectionProps) {
  const [editing, setEditing] = useState<Message | null>(null);
  const [removing, setRemoving] = useState<Message | null>(null);
  const shown = messages.filter((message) => message.own || message.clips > 0);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editing) return;
    const form = new FormData(event.currentTarget);
    const texts: MessageTexts = {};
    for (const id of languages) {
      const text = String(form.get(id) ?? '').trim();
      if (text) texts[id] = text;
    }
    if (Object.keys(texts).length === 0) return;
    await window.gestura.training.changeMessage(editing.id, texts);
    setEditing(null);
    await onChange();
  };
  const remove = async (message: Message) => {
    await window.gestura.training.removeMessage(message.id);
    setRemoving(null);
    await onChange();
  };

  return (
    <section className="section" aria-label={words.tabs.messages}>
      <p>{words.messagesIntro(MIN_CLIPS)}</p>
      {shown.length === 0 ? (
        <Empty title={words.noMessages}>
          <p>{words.noMessagesText}</p>
        </Empty>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>{words.message}</th>
              <th>{words.clipCount}</th>
              <th>{words.peopleCount}</th>
              <td />
            </tr>
          </thead>
          <tbody>
            {shown.map((message) => {
              const text = textIn(message.texts, language);
              return (
                <tr key={message.id}>
                  <td>{text}</td>
                  <td>{message.clips}</td>
                  <td>{message.people}</td>
                  <td>
                    {message.own && (
                      <div className="row">
                        <Button
                          compact
                          icon={Pencil}
                          aria-label={`${words.edit}: ${text}`}
                          onClick={() => setEditing(message)}
                        />
                        <Button
                          compact
                          icon={Trash2}
                          aria-label={`${words.delete}: ${text}`}
                          onClick={() => setRemoving(message)}
                        />
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {editing && (
        <Dialog title={words.editTitle} onClose={() => setEditing(null)}>
          <form onSubmit={(event) => void save(event)}>
            <p>{words.editText}</p>
            {languages.map((id) => (
              <div key={id} className="field">
                <label htmlFor={`text-${id}`}>{words.languages[id]}</label>
                <input
                  id={`text-${id}`}
                  name={id}
                  lang={id}
                  className="input"
                  maxLength={300}
                  defaultValue={editing.texts[id] ?? ''}
                />
              </div>
            ))}
            <div className="row">
              <Button tone="primary" type="submit">
                {words.save}
              </Button>
              <Button onClick={() => setEditing(null)}>{words.cancel}</Button>
            </div>
          </form>
        </Dialog>
      )}
      {removing && (
        <Dialog
          title={words.deleteMessage(textIn(removing.texts, language))}
          onClose={() => setRemoving(null)}
        >
          <div className="section">
            <p>{words.deleteText}</p>
            <div className="row">
              <Button tone="danger" onClick={() => void remove(removing)}>
                {words.delete}
              </Button>
              <Button onClick={() => setRemoving(null)}>{words.cancel}</Button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  );
}
