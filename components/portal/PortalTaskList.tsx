'use client'

import { useMemo, useState } from 'react'
import { TaskBoard } from '@/components/tasks/TaskBoard'
import { TaskTable } from '@/components/tasks/TaskTable'
import { TaskFilterToolbar } from '@/components/tasks/TaskFilterToolbar'
import { Card } from '@/components/ui/primitives'
import { codeSearchPrefix } from '@/lib/utils'
import type { AssigneeOption, TaskAssignerInfo } from '@/lib/queries'
import type { TaskSummary } from '@/types/database'

type StaffOption = AssigneeOption & { role?: string }

export function PortalTaskList({
  tasks, names, meId, people, taskAssigners,
}: {
  tasks: TaskSummary[]
  names: Record<string, string>
  meId: string
  people: StaffOption[]
  taskAssigners: Record<string, TaskAssignerInfo>
}) {
  const [scope, setScope] = useState<'mine' | 'assigned' | 'all'>('mine')
  const [view, setView] = useState<'board' | 'list'>('board')
  const [status, setStatus] = useState('all')
  const [assignee, setAssignee] = useState('')
  const [assignedBy, setAssignedBy] = useState('')
  const [due, setDue] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')

  const myTasks = useMemo(
    () => tasks.filter(task => task.assignee_id === meId),
    [meId, tasks],
  )
  const assignedByMeTasks = useMemo(() => tasks.filter(task => task.assigned_by === meId), [meId, tasks])
  const visibleTasks = useMemo(() => {
    const availableTasks = scope === 'mine' ? myTasks : scope === 'assigned' ? assignedByMeTasks : tasks
    const taskNumberPrefix = codeSearchPrefix(search, 'GP')
    const query = search.trim().toLowerCase()

    return availableTasks.filter(task => {
      if (view === 'list' && status === 'active' && ['completed', 'cancelled'].includes(task.status)) return false
      if (view === 'list' && status !== 'all' && status !== 'active' && task.status !== status) return false
      if (assignee && task.assignee_id !== assignee) return false
      if (assignedBy && task.assigned_by !== assignedBy) return false
      if (due && task.due_date !== due) return false
      const taskNumberMatches = !!taskNumberPrefix && String(task.task_number).startsWith(taskNumberPrefix)
      const titleMatches = !!query && task.title.toLowerCase().includes(query)
      if (query && !taskNumberMatches && !titleMatches) return false
      return true
    })
  }, [assignee, assignedBy, assignedByMeTasks, due, myTasks, search, scope, status, tasks, view])

  const filtered = Boolean(searchInput.trim() || status !== 'all' || assignee || assignedBy || due)
  function clearFilters() {
    setStatus('all')
    setAssignee('')
    setAssignedBy('')
    setDue('')
    setSearchInput('')
    setSearch('')
  }

  return (
    <div className="task-search-page task-page-entrance">
      <TaskFilterToolbar
        scope={scope}
        scopeTabStyle="portal"
        onScopeChange={value => {
          setScope(value)
          if (value === 'mine') setAssignee('')
        }}
        scopeCounts={{ mine: myTasks.length, assigned: assignedByMeTasks.length, all: tasks.length }}
        showAssignedScope
        view={view}
        onViewChange={setView}
        status={status}
        onStatusChange={setStatus}
        people={people.map(person => ({
          value: person.id,
          label: person.name,
          avatarUrl: person.avatarUrl,
          role: person.avatarRole,
        }))}
        assignee={assignee}
        onAssigneeChange={setAssignee}
        showAssigneeFilter
        assigners={people.map(person => ({
          value: person.id,
          label: person.name,
          avatarUrl: person.avatarUrl,
          role: person.avatarRole,
        }))}
        assignedBy={assignedBy}
        onAssignedByChange={setAssignedBy}
        showAssignedByFilter
        due={due}
        onDueChange={setDue}
        searchInput={searchInput}
        onSearchInput={setSearchInput}
        onSearch={setSearch}
        filtered={filtered}
        onClearFilters={clearFilters}
        showDepartmentFilter={false}
        departments={[]}
        department=""
        onDepartmentChange={() => undefined}
      />

      {view === 'board' ? (
        <TaskBoard
          tasks={visibleTasks}
          names={names}
          assignOptions={people}
          hrefBase="/portal/tasks"
          scope={scope}
          readOnly={scope !== 'mine'}
          editableTaskActorId={scope === 'mine' ? meId : undefined}
          editableStatuses={['todo', 'in_manual_process', 'in_system_process', 'ready_for_review']}
        />
      ) : (
        <Card className="overflow-hidden">
          <TaskTable
            tasks={visibleTasks}
            names={names}
            hrefBase="/portal/tasks"
            showClient={false}
            showAssignee
            showAssignedBy
            scope={scope}
            taskAssigners={taskAssigners}
            empty={{
              title: scope === 'mine' ? 'No tasks assigned to you yet'
                : scope === 'assigned' ? 'No tasks assigned by you'
                : 'No tasks for your client yet',
              description: search || filtered
                ? 'Try changing or clearing the filters.'
                : scope === 'mine'
                  ? 'Tasks assigned to your client account will appear here.'
                  : scope === 'assigned'
                    ? 'Tasks you assigned will appear here.'
                    : 'Public tasks for your client and tasks created for your tickets will appear here.',
            }}
          />
        </Card>
      )}
    </div>
  )
}
