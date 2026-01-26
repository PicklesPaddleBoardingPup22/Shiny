import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { usePageContext } from '../contexts/PageContext';

const roleMap = {
  'Aidan': 'Go to Market',
  'Damien': 'Voice AI Expert',
  'Erin': 'Business Operations',
  'Hanan': 'Engineer',
  'Jack': 'Developer Relations',
  'Stuart': 'Strategist',
  'Travis': 'Engineer',
};

export default function Team() {
  const { setPageContext, clearPageContext } = usePageContext();
  const [teamMembers, setTeamMembers] = useState([]);
  const [loading, setLoading] = useState(true);

  // Set page context
  useEffect(() => {
    setPageContext({ page_type: 'team_list' });
    return () => clearPageContext();
  }, [setPageContext, clearPageContext]);

  useEffect(() => {
    fetch('/api/users')
      .then(res => res.json())
      .then(users => {
        setTeamMembers(users);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <span className="text-4xl animate-pulse">👤</span>
          <p className="text-gray-500 mt-2">Loading team...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
          <span>👤</span> The Lab Team
        </h1>
        <p className="text-gray-500 mt-1">Meet the scientists behind the experiments</p>
      </div>

      {/* Team Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {teamMembers.map((member) => (
          <Link
            key={member.id}
            to={`/team/${member.id}`}
            className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 hover:shadow-md hover:border-blue-200 transition-all cursor-pointer"
          >
            <div className="flex items-start gap-4">
              <img
                src={member.profilePicUrl || `/team/${member.name.toLowerCase()}.png`}
                alt={member.name}
                className="w-14 h-14 rounded-full object-cover shadow-md"
              />
              <div className="flex-1">
                <h3 className="font-semibold text-gray-800">{member.name}</h3>
                <p className="text-blue-600 text-sm font-medium">{member.scientistName}</p>
                <p className="text-gray-500 text-sm mt-1">{roleMap[member.name] || 'Team Member'}</p>
              </div>
            </div>
            {/* Skills preview */}
            {member.skills && member.skills.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1">
                {member.skills.slice(0, 3).map((skill, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded text-xs"
                  >
                    {skill}
                  </span>
                ))}
                {member.skills.length > 3 && (
                  <span className="px-2 py-0.5 text-gray-400 text-xs">
                    +{member.skills.length - 3}
                  </span>
                )}
              </div>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
