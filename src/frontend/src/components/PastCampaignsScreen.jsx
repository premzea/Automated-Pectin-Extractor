import React, { useState, useEffect } from 'react';
import { Database, Calendar, BrainCircuit, ArrowRight } from 'lucide-react';

export default function PastCampaignsScreen({ onReviewCampaign }) {
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchCampaigns = async () => {
      try {
        const res = await fetch('http://127.0.0.1:5000/api/campaign/list');
        if (res.ok) {
          const data = await res.json();
          setCampaigns(data);
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    fetchCampaigns();
  }, []);

  return (
    <div className="flex-1 flex flex-col p-8 max-w-4xl mx-auto w-full">
      <div className="mb-8">
        <h2 className="text-3xl font-bold text-white mb-2 flex items-center gap-3">
          <Database className="w-8 h-8 text-purple-400" />
          Past Campaigns
        </h2>
        <p className="text-slate-400">Review completed AI optimization simulation results and Bayesian posteriors.</p>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
        </div>
      ) : campaigns.length === 0 ? (
        <div className="glass-card p-12 text-center rounded-2xl border border-slate-800">
          <p className="text-slate-500 mb-4">No completed campaigns found.</p>
          <p className="text-sm text-slate-600">Run a Simulation Campaign to completion to save it here.</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {campaigns.map((camp) => {
            const date = new Date(camp.timestamp_utc).toLocaleString();
            return (
              <div 
                key={camp.campaign_id}
                onClick={() => onReviewCampaign(camp.campaign_id)}
                className="glass-card p-5 rounded-2xl border border-slate-700/50 hover:border-purple-500/50 hover:bg-slate-800/80 transition-all cursor-pointer group flex items-center justify-between"
              >
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-full bg-purple-500/10 flex items-center justify-center mt-1">
                    <BrainCircuit className="w-5 h-5 text-purple-400" />
                  </div>
                  <div>
                    <h3 className="font-bold text-white text-lg font-mono">{camp.campaign_id}</h3>
                    <div className="flex items-center gap-4 text-sm mt-1 text-slate-400">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-4 h-4" /> {date}
                      </span>
                      <span className="bg-slate-800 px-2 py-0.5 rounded text-slate-300">
                        Model: {camp.model_id}
                      </span>
                      {camp.final_mape !== null && (
                        <span className="text-emerald-400 font-mono bg-emerald-500/10 px-2 py-0.5 rounded">
                          MAPE: {camp.final_mape.toFixed(1)}%
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="text-slate-500 group-hover:text-purple-400 transition-colors pr-2">
                  <ArrowRight className="w-6 h-6" />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
