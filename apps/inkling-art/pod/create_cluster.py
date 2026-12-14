import json, os, sys
from together import Together
c=Together()
try:
    r=c.clusters.create(cluster_name="inkling-art",gpu_type="H100_SXM",num_gpus=0,num_preemptible_gpus=8,
        region="us-central-8",billing_type="ON_DEMAND",cluster_type="KUBERNETES",
        nvidia_version_id="019ca533-289f-7219-a3d5-8d67d224f785",project_id=os.environ["TOGETHER_PROJECT_ID"],
        shared_volume={"region":"us-central-8","size_tib":1,"volume_name":"inkling-art-vol"})
    print(json.dumps(r.model_dump(), default=str))
except Exception as e:
    print(json.dumps({"error":str(e)[:500]}))
